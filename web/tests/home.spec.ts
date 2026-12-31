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
