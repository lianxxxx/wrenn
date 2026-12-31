import { expect, test } from "@playwright/test";
import { readFileSync } from "fs";
import { join } from "path";

// desktop/resources/CREDITS.md is the source of truth for the songs that ship inside the app
const songs = readFileSync(join(__dirname, "../../desktop/resources/CREDITS.md"), "utf8")
  .split("\n")
  .filter((line) => line.startsWith("| music/"))
  .map((line) => line.split("|").map((cell) => cell.trim()));

test("every song in the app is on the credits page, with its artist and link", async ({ page }) => {
  await page.goto("/credits");
  expect(songs.length).toBeGreaterThan(0);
  for (const [, , title, artist, link] of songs) {
    const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: title, exact: true }) });
    await expect(row, title).toContainText(artist);
    await expect(row.getByRole("link"), title).toHaveAttribute("href", link);
  }
});
