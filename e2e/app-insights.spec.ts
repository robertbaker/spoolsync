import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

test("insights invite loading when nothing is loaded", async ({ page }) => {
  await page.goto(`${APP_URL}#/insights`);
  await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Load an inventory to see insights" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Load inventories" }).click();
  await expect(page).toHaveURL(/#\/load$/);
});

test("insights chart, health, filters, and report work with the sample inventories", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories", { exact: false })).toBeVisible();
  await page.goto(`${APP_URL}#/insights`);

  // A stat card per service.
  const stats = page.getByRole("list", { name: "Loaded services" });
  await expect(stats.getByRole("listitem")).toHaveCount(2);

  // The remaining-filament chart offers several groupings and remembers the choice.
  const group = page.getByRole("group", { name: "Group the chart" });
  await expect(page.locator("#insights-remaining-title")).toHaveText(
    "Remaining filament by service",
  );
  await group.getByRole("button", { name: "By material" }).click();
  await expect(group.getByRole("button", { name: "By material" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#insights-remaining-title")).toHaveText(
    "Remaining filament by material",
  );
  await expect(page.getByRole("img", { name: /^PLA: .* remaining across/ })).toBeVisible();
  await page.getByText("View as table").first().click();
  await expect(page.getByRole("table", { name: "Remaining filament by material" })).toBeVisible();
  await page.reload();
  await expect(page.locator("#insights-remaining-title")).toHaveText(
    "Remaining filament by material",
  );

  // The sample data records no prices and is never added to the stock trend.
  await expect(
    page.getByText("No loaded spool has both a price and a full weight", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByText("Sample data is not recorded", { exact: false })).toBeVisible();

  // Health score and narrowing chips.
  await expect(page.getByRole("meter", { name: "Data health score" })).toBeVisible();
  const priceChip = page.getByRole("button", { name: /^No price/ });
  await priceChip.click();
  await expect(priceChip).toHaveAttribute("aria-pressed", "true");
  const matches = page.getByRole("region", { name: /^No price: \d+ spools?$/ });
  await expect(matches).toBeVisible();
  const watch = matches.getByRole("button", { name: /^Watch / }).first();
  await watch.click();
  await expect(watch).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table", { name: "Watched spools" })).toBeVisible();
  await page
    .getByRole("button", { name: /^Stop watching / })
    .first()
    .click();
  await expect(page.getByRole("table", { name: "Watched spools" })).toHaveCount(0);

  // Health checks open on the Inventory screen with its issue filter.
  const issueLink = page.locator('a.chip[href^="#/inventory?issue="]').first();
  if (await issueLink.count()) {
    await issueLink.click();
    await expect(page).toHaveURL(/#\/inventory\?issue=/);
    await page.goBack();
  }

  // The report can be viewed and downloaded.
  await page.getByText("View report").click();
  await expect(page.getByRole("region", { name: "Report preview" })).toBeVisible();
  const [csv] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/^spoolsync-inventory-report-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("insights fit a 390px screen without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories", { exact: false })).toBeVisible();
  await page.goto(`${APP_URL}#/insights`);
  await expect(page.getByRole("meter", { name: "Data health score" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
