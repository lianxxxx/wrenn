import { expect, test } from "@playwright/test";

test("the main menu and the footer links have names, and lead to a real part of the page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("navigation", { name: "Product" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "More" })).toBeVisible();
  const targets = await page.locator('a[href*="#"]').evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).hash.slice(1)).filter(Boolean));
  expect(targets.length).toBeGreaterThan(0);
  for (const id of new Set(targets)) await expect(page.locator(`[id="${id}"]`), id).toHaveCount(1);
});

test("a question opens with the keyboard, and names the button the app really has", async ({ page }) => {
  await page.goto("/");
  const row = page.locator("details", { hasText: "Do I need to know video editing?" });
  await expect(row).toHaveJSProperty("open", false);
  await row.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(row).toHaveJSProperty("open", true);
  await expect(row).toContainText("Make my video");
});

test("dark mode stays on the next visit", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
});

test("a wrong link shows Wrenn's own page, with a way back", async ({ page }) => {
  const answer = await page.goto("/no-such-page");
  expect(answer?.status()).toBe(404);
  await page.getByRole("link", { name: "Back to home", exact: true }).click();
  await expect(page).toHaveURL("/");
});
