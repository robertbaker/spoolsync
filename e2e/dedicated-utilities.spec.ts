import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

const spoolio = {
  name: "spoolio-export.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      version: 1,
      filaments: [{ id: "spoolio-1", type: "PLA", brand: "Example", colorName: "Blue" }],
    }),
  ),
};

test("mobile app navigation keeps tools and storage settings local", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles([spoolio]);
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();

  const mobileNavigation = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await mobileNavigation.getByRole("link", { name: "Health" }).click();
  await expect(page.getByRole("heading", { name: "Inventory health" })).toBeVisible();
  await expect(page.getByText("No remaining weight")).toBeVisible();
  await expect(page.getByText("No spools are at or below the low-stock threshold.")).toBeVisible();

  await mobileNavigation.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("#settings-title")).toBeVisible();
  await expect(page.getByText(new URL(APP_URL).host, { exact: false })).toBeVisible();
  // Settings never hands a task to another site; only the About section links out.
  await expect(
    page.locator('#main-content a[href^="https://"]:not([aria-labelledby="about-title"] a)'),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Clear loaded inventories" }).click();
  await expect(page.getByRole("heading", { name: "Clear 1 inventory?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep inventories" }).click();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();

  await page.getByRole("button", { name: "Clear loaded inventories" }).click();
  await page.getByRole("button", { name: "Clear inventories" }).click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();

  await mobileNavigation.getByRole("link", { name: "Health" }).click();
  await expect(page.getByText("Load an inventory to get started")).toBeVisible();
});

test("mobile bottom navbar, tablet rail, and Starwind collapsible disclosure work across viewports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP_URL}#/load`);

  const bottomNav = page.locator("nav.mobile-bottom-nav");
  await expect(bottomNav).toBeVisible();
  const navBox = await bottomNav.boundingBox();
  expect(navBox).not.toBeNull();
  expect(navBox!.y).toBeGreaterThan(700);
  await expect(bottomNav.getByRole("link", { name: "Inventory" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const formatsTrigger = page.getByRole("button", { name: "Supported export formats" });
  await expect(formatsTrigger).toHaveAttribute("aria-expanded", "false");
  await formatsTrigger.click();
  await expect(formatsTrigger).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("region", { name: "Supported export formats" }).getByText("3DFilamentProfiles"),
  ).toBeVisible();

  await page.setViewportSize({ width: 820, height: 1024 });
  await expect(bottomNav).toBeHidden();
  const rail = page.locator("aside.rail");
  await expect(rail).toBeVisible();
  // The icon-only rail peeks open under the pointer and animates its width, so move the pointer
  // away and wait for the width to settle.
  await page.mouse.move(700, 600);
  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar", "collapsed");
  await expect
    .poll(async () => (await rail.boundingBox())?.width ?? Infinity)
    .toBeLessThanOrEqual(80);
});
