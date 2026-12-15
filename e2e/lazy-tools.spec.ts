import { expect, test } from "@playwright/test";

// Each language downloads on its own. This checks that a saved language is in place for the first
// render.

test("a saved language is applied before the first render", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("spoolsync:language", "de"));
  await page.goto("/cli");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});
