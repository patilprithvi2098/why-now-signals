import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(readFileSync(new URL("fixture.json", import.meta.url)));
const open = async (page) => {
  await page.route("**/api/saved", (r) => r.fulfill({ json: fixture }));
  await page.goto("/tool");
  await page.getByRole("button", { name: "Open last saved run" }).click();
  await page.locator(".lead summary").first().click();
};

test("shows the contact Hunter returns", async ({ page }) => {
  await page.route("**/api/contact", (r) => r.fulfill({ json: { contact: { name: "Test Person", title: "CFO", email: "test@example.com", confidence: 90, roleMatch: true }, matched: "Example", size: "11-50", certain: false } }));
  await open(page);
  await page.getByRole("button", { name: "Find contact" }).first().click();
  await expect(page.getByText("Test Person, CFO: test@example.com")).toBeVisible();
  await expect(page.getByText("Company size: 11-50")).toBeVisible();
});

test("without a key the card explains and keeps working", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Find contact" }).first().click();
  await expect(page.getByText("Add HUNTER_API_KEY")).toBeVisible();
  await expect(page.getByRole("button", { name: "Find contact" }).first()).toBeEnabled();
});

test("drafts open in the sender's own Gmail with the opener filled in", async ({ page }) => {
  await open(page);
  await page.getByLabel(/Your email/).fill("me@example.com");
  const draft = page.getByRole("link", { name: "Draft in my Gmail" }).first();
  await draft.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
  await draft.click();
  const url = new URL(await draft.getAttribute("href"));
  expect(url.hostname).toBe("mail.google.com");
  expect(url.searchParams.get("authuser")).toBe("me@example.com");
  expect(url.searchParams.get("body")).toBe(fixture.leads[0].angle);
});
