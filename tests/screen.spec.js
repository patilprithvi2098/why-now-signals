import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(readFileSync(new URL("fixture.json", import.meta.url)));
const ndjson = (...msgs) => msgs.map((m) => JSON.stringify(m)).join("\n") + "\n";

let sent;
async function stubRun(page, body = ndjson({ step: "Searching", plan: fixture.plan }, { result: fixture }), delay = 0) {
  sent = [];
  await page.route("**/api/run", async (route) => {
    sent.push(route.request().postDataJSON());
    await new Promise((r) => setTimeout(r, delay));
    await route.fulfill({ contentType: "application/x-ndjson", body });
  });
}
const fill = async (page, product = "Expense software", icp = "Indian companies") => {
  await page.getByLabel("Product description or website address").fill(product);
  await page.getByLabel("Ideal customer").fill(icp);
};
const go = (page) => page.getByRole("button", { name: "Find companies" });

test.beforeEach(async ({ page }) => {
  await stubRun(page);
  await page.goto("/tool");
});

test("empty form sends nothing", async ({ page }) => {
  await go(page).click();
  expect(sent).toHaveLength(0);
});

test("very long input is capped", async ({ page }) => {
  await fill(page, "x".repeat(5000), "y".repeat(5000));
  expect((await page.getByLabel("Product description or website address").inputValue()).length).toBe(2000);
  expect((await page.getByLabel("Ideal customer").inputValue()).length).toBe(500);
});

test("valid search shows ranked companies, evidence and rejects", async ({ page }) => {
  await fill(page);
  await go(page).click();
  await expect(page.locator(".lead")).toHaveCount(fixture.leads.length);
  await page.locator(".lead summary").first().click();
  await expect(page.getByText("Our inference").first()).toBeVisible();
  await expect(page.getByText(/candidates rejected/)).toBeVisible();
});

test("a second search cannot start while one is running", async ({ page }) => {
  await stubRun(page, undefined, 800);
  await fill(page);
  await go(page).click();
  await expect(go(page)).toBeDisabled();
  await page.getByLabel("Ideal customer").press("Enter");
  await expect(page.locator(".lead").first()).toBeVisible();
  await page.getByRole("button", { name: /What we look for/ }).click();
  await page.getByRole("button", { name: "Search again with my changes" }).click();
  await expect(go(page)).toBeDisabled();
  await page.getByRole("button", { name: /What we look for/ }).click();
  await page.getByRole("button", { name: "Search again with my changes" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".lead").first()).toBeVisible();
  expect(sent).toHaveLength(2);
});

test("a server error is shown in plain words and the button works again", async ({ page }) => {
  await stubRun(page, ndjson({ error: "The search failed. Try again, or open the saved run." }));
  await fill(page);
  await go(page).click();
  await expect(page.getByRole("alert")).toContainText("The search failed");
  await expect(go(page)).toBeEnabled();
});

test("keyboard only works", async ({ page }) => {
  await page.getByLabel("Product description or website address").focus();
  await page.keyboard.type("Expense software");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Indian companies");
  await page.keyboard.press("Enter");
  await expect(page.locator(".lead").first()).toBeVisible();
});

test("saved run is labelled and search again reuses its own inputs", async ({ page }) => {
  await page.route("**/api/saved", (r) => r.fulfill({ json: fixture }));
  await fill(page, "Something else", "Someone else");
  await page.getByRole("button", { name: "Open last saved run" }).click();
  await expect(page.getByText(/Saved run from .* not live/)).toBeVisible();
  await page.getByRole("button", { name: /What we look for/ }).click();
  await page.getByRole("button", { name: "Search again with my changes" }).click();
  await expect.poll(() => sent[0]?.product).toBe(fixture.product);
});

test("web text is never run as HTML", async ({ page }) => {
  const evil = structuredClone(fixture);
  evil.leads[0].company = "<img src=x onerror=window.pwned=1>";
  evil.leads[0].signals[0].url = "javascript:window.pwned=1";
  await stubRun(page, ndjson({ result: evil }));
  await fill(page);
  await go(page).click();
  await expect(page.locator(".lead").first()).toContainText("<img");
  expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
});

test("server refuses bad requests without crashing", async ({ request }) => {
  for (const data of ["null", "[]", "not json", '{"product":"","icp":""}', '{"product":"a","icp":"b","plan":{}}']) {
    const res = await request.post("/api/run", { data, headers: { "content-type": "application/json" } });
    expect(res.status(), data).toBe(400);
  }
  expect((await request.get("/")).status()).toBe(200);
});

for (const scheme of ["light", "dark"]) {
  for (const width of [375, 768, 1280]) {
    test(`layout and accessibility, ${scheme} ${width}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 900 });
      await fill(page);
      await go(page).click();
      await page.locator(".lead summary").first().click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
      await page.screenshot({ path: `test-results-screens/${scheme}-${width}.png` });
    });
  }
}

test("trigger panel opens over the whole page and closes with Escape", async ({ page }) => {
  await fill(page);
  await go(page).click();
  await page.getByRole("button", { name: /What we look for/ }).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box.width).toBe(page.viewportSize().width);
  expect(box.height).toBe(page.viewportSize().height);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});
