import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { waitForAnimations } from "./wait-for-animations";

async function violations(page: Page) {
  await waitForAnimations(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "best-practice"])
    .analyze();
  return results.violations.map((violation) => ({
    id: violation.id,
    targets: violation.nodes.slice(0, 3).map((node) => node.target.join(" ")),
  }));
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`accessibility (${colorScheme})`, () => {
    test.use({ colorScheme });

    test("home page has no detectable violations", async ({ page }) => {
      await page.goto("/");
      expect(await violations(page)).toEqual([]);
    });

    test("changelog dialog has no detectable violations", async ({ page }) => {
      await page.route("https://raw.githubusercontent.com/**", (route) =>
        route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": "*" },
          body: "## [0.2.0](https://github.com/robertbaker/spoolsync/compare/a...b) (2026-10-28)\n\n### Bug Fixes\n\n* **sync:** retain logs ([3aa6df2](https://github.com/robertbaker/spoolsync/commit/3aa6df2bb))\n",
        }),
      );
      await page.goto("/");
      await page.getByRole("button", { name: /show what is new/ }).click();
      await expect(page.getByRole("dialog", { name: "What's new" })).toContainText("retain logs");
      expect(await violations(page)).toEqual([]);
    });

    test("saved-settings dialog has no detectable violations", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Saved settings" }).click();
      await expect(page.getByRole("dialog", { name: "Saved in this browser" })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("cli page has no detectable violations", async ({ page }) => {
      await page.goto("/cli");
      expect(await violations(page)).toEqual([]);
    });

    test("credits page has no detectable violations", async ({ page }) => {
      await page.goto("/credits");
      expect(await violations(page)).toEqual([]);
    });

    test("privacy page has no detectable violations", async ({ page }) => {
      await page.goto("/privacy");
      expect(await violations(page)).toEqual([]);
    });

    test("offline page has no detectable violations", async ({ page }) => {
      await page.goto("/offline");
      expect(await violations(page)).toEqual([]);
    });

    test("not-found page has no detectable violations", async ({ page }) => {
      await page.goto("/404");
      expect(await violations(page)).toEqual([]);
    });

    test("resources archive and article pages have no detectable violations", async ({ page }) => {
      await page.goto("/resources");
      expect(await violations(page)).toEqual([]);
      await page.goto("/resources/introducing-the-cli");
      expect(await violations(page)).toEqual([]);
    });
  });
}
