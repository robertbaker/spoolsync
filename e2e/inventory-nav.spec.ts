import { expect, test } from "@playwright/test";

test.describe("Top navigation", () => {
  test("lists the main pages and marks the current one", async ({ page }) => {
    await page.goto("/cli");
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(nav.getByRole("link", { name: "Resources" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "CLI" })).toHaveAttribute("aria-current", "page");
  });

  test("has no command palette or shortcuts dialog", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("combobox", { name: "Command palette" })).toHaveCount(0);
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
  });

  test("the accent picker changes the accent color", async ({ page }) => {
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Accent color", exact: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page
      .getByRole("radiogroup", { name: "Accent color" })
      .getByRole("radio", { name: "Ocean" })
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-palette", "ocean");
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("the menu button opens the page links", async ({ page }) => {
      await page.goto("/");
      await page.locator("#mobile-menu-btn").click();
      await expect(page.getByRole("link", { name: "CLI", exact: true }).first()).toBeVisible();
    });

    test("the page does not scroll sideways", async ({ page }) => {
      await page.goto("/resources");
      const scrolls = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(scrolls).toBe(false);
    });
  });
});

test.describe("Supported tools matrix", () => {
  test("lists every tool and filters by search and capability", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("#supported-tools");
    const rows = section.locator("[data-matrix-row]");
    const shown = section.locator("[data-matrix-row]:not([hidden])");
    const total = await rows.count();
    expect(total).toBeGreaterThanOrEqual(13);
    await expect(section.locator("#matrix-status")).toContainText(`all ${total} tools`);

    await section.getByRole("button", { name: "Can write back" }).click();
    const writable = await shown.count();
    expect(writable).toBeLessThan(total);
    await expect(section.getByRole("button", { name: "Can write back" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(rows.filter({ hasText: "Spoolstock" }).first()).toBeHidden();

    await section.getByRole("button", { name: "All", exact: true }).click();
    await section.getByRole("searchbox", { name: "Search supported tools" }).fill("excel");
    await expect(shown).toHaveCount(1);
    await expect(shown).toContainText("SpoolMaster");

    await section.getByRole("searchbox", { name: "Search supported tools" }).fill("nothing here");
    await expect(section.locator("#matrix-empty")).toBeVisible();
  });

  test("shows each tool as a card on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/#supported-tools");
    const first = page.locator("#supported-tools [data-matrix-row]").first();
    await expect(first).toBeVisible();
    await expect(first.getByText("Write back", { exact: true })).toBeVisible();
    const scrolls = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(scrolls).toBe(false);
  });
});
