import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(readFileSync(new URL("fixture.json", import.meta.url)));
test.beforeEach(({ page }) => page.route("**/api/runs", (r) => r.fulfill({ json: [fixture] })));

const openRun = async (page) => {
  await page.goto("/app#runs");
  await page.getByRole("button", { name: "Open", exact: true }).first().click();
  await expect(page.locator("article").first()).toBeVisible();
};

test("every open starts empty, saved runs reopen, filter, save and detail work", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByRole("button", { name: "Find companies" })).toBeVisible();
  await page.goto("/app#overview");
  await expect(page.getByText("Companies discovered").locator("..")).toContainText("0");
  await page.getByRole("link", { name: "Companies", exact: true }).click();
  await expect(page.getByText("No companies yet")).toBeVisible();
  await openRun(page);
  await page.getByLabel("Filter by name").fill(fixture.leads[0].company);
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Save company" }).click();
  await page.locator("article h3 a").click();
  await expect(page.getByText("Check the proof")).toBeVisible();
  await page.getByRole("link", { name: "Saved Lists" }).click();
  await expect(page.locator("article")).toHaveCount(1);
});

for (const width of [375, 1280]) {
  test(`dashboard has no overflow or accessibility faults at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    for (const hash of ["overview", "find", "companies", "signals", "lists", "runs", `company/run/${encodeURIComponent(fixture.leads[0].company)}`]) {
      if (hash === "overview") await openRun(page);
      await page.evaluate((h) => (location.hash = h), hash);
      await page.locator("main h1:visible, main h3:visible").first().waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash).toBe(true);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(violations.map((v) => hash + " " + v.id + " " + v.nodes[0].target)).toEqual([]);
    }
  });
}

test("trigger panel opens and search again sends the edited events", async ({ page }) => {
  let sent;
  await page.route("**/api/run", (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ result: fixture }) + "\n" });
  });
  await openRun(page);
  await page.getByRole("button", { name: /What we look for/ }).click();
  await page.getByLabel("Event we look for").first().fill("A new office opens");
  await page.getByRole("button", { name: "Search again with my changes" }).click();
  await expect.poll(() => sent?.plan.triggers[0].event).toBe("A new office opens");
  await expect(page).toHaveURL(/#companies/);
  await expect(page.getByText("Results from the search you just ran.")).toBeVisible();
});

test("website alone is enough, and the ideal customer can be suggested", async ({ page }) => {
  let sent;
  await page.route("**/api/icp", (r) => r.fulfill({ json: { icp: "Indian SaaS firms with 10 to 100 people" } }));
  await page.route("**/api/run", (r) => ((sent = r.request().postDataJSON()), r.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ result: fixture }) + "\n" })));
  await page.goto("/app#find");
  await page.getByLabel(/Your website/).fill("sbl.so");
  await page.getByRole("button", { name: "Find companies" }).click();
  await expect.poll(() => sent).toMatchObject({ product: "sbl.so", icp: "" });
  await expect(page).toHaveURL(/#companies/);
  await page.goto("/app#find");
  await page.getByLabel(/Your website/).fill("sbl.so");
  await page.getByRole("button", { name: "Suggest from my website" }).click();
  await expect(page.getByLabel(/Ideal customer/)).toHaveValue("Indian SaaS firms with 10 to 100 people");
});

test("person, email and confirmed send; cancelling sends nothing", async ({ page }) => {
  const sent = [];
  await page.route("**/api/contact", (r) => r.fulfill({ json: { contact: { name: "Test Person", title: "CFO", email: "test@example.com" }, certain: true } }));
  await page.route("**/api/send", (r) => (sent.push(r.request().postDataJSON()), r.fulfill({ json: { sent: true, to: "test@example.com", from: "me@example.com" } })));
  await openRun(page);
  await page.getByRole("button", { name: "Find the right person" }).click();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("test@example.com");
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Send email" }).click();
  expect(sent).toHaveLength(0);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Send email" }).click();
  await expect(page.getByText("Sent to test@example.com from me@example.com.")).toBeVisible();
  expect(sent[0].body).toContain("Hi Test,");
});

test("LinkedIn profiles from Exa are listed, and a missing key is explained", async ({ page }) => {
  await openRun(page);
  await page.getByRole("button", { name: "Find on LinkedIn" }).click();
  await expect(page.getByText("Add EXA_API_KEY")).toBeVisible();
  await page.route("**/api/people", (r) => r.fulfill({ json: { people: [{ title: "Test Person - CFO", url: "https://www.linkedin.com/in/test", mentions: true }] } }));
  await page.getByRole("button", { name: "Find on LinkedIn" }).click();
  await expect(page.getByRole("link", { name: "Test Person - CFO" })).toBeVisible();
});

test("cross-check lists trusted pages without claiming the event is proven", async ({ page }) => {
  await page.route("**/api/check", (r) => r.fulfill({ json: { pages: [{ title: "Acme raises funds", url: "https://inc42.com/buzz/acme", date: "2026-12-01" }] } }));
  await openRun(page);
  await page.getByRole("button", { name: "Cross-check on trusted sites" }).click();
  await expect(page.getByRole("link", { name: "Acme raises funds" })).toBeVisible();
  await expect(page.getByText("Open one to confirm the event itself.")).toBeVisible();
});

test("filter chips change the list and arrow keys move through it", async ({ page }) => {
  await openRun(page);
  const all = await page.locator(".item").count();
  await page.getByRole("button", { name: /Verified/ }).click();
  const verified = fixture.leads.filter((l) => l.signals.some((s) => s.verified)).length;
  await expect(page.locator(".item")).toHaveCount(verified);
  await page.getByRole("button", { name: /All/ }).click();
  await expect(page.locator(".item")).toHaveCount(all);
  await page.locator("#view h1").click();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".item.on h3")).toHaveText(fixture.leads[1].company);
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".item.on h3")).toHaveText(fixture.leads[0].company);
});

test("odd links and damaged saved data do not break the screen", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("savedCompanies", "[null, 5]"));
  await openRun(page);
  for (const hash of ["company/run/%E0%A4%A", "constructor", "toString", "__proto__", "hasOwnProperty", "lists"]) {
    await page.evaluate((h) => (location.hash = h), hash);
    await expect(page.locator("#find:visible, #view:visible > *").first()).toBeVisible();
  }
  await page.addInitScript(() => localStorage.setItem("savedCompanies", '{"a":1}'));
  await openRun(page);
  expect(errors).toEqual([]);
});
