import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

test("the material chart can show a real Other material and the grouped remainder", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: ["Other", "PLA", "ABS", "ASA", "PETG", "TPU", "PC"].map((type, i) => ({
          id: String(i + 1),
          type,
          colorName: `Color ${i}`,
          weightRemaining: 700 - 100 * i,
        })),
      }),
    ),
  });
  await expect(page.getByRole("link", { name: /7 spools\b/ })).toBeVisible();
  await page.goto(`${APP_URL}#/insights`);
  await expect(page.getByRole("img", { name: /^Other: .* remaining across/ })).toHaveCount(2);
  await page.getByText("View as table").first().click();
  const table = page.getByRole("table", { name: "Remaining filament by material" });
  await expect(table.getByRole("rowheader", { name: "Other", exact: true })).toHaveCount(2);
});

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

test("InsightsDuplicates Different spools dismisses a duplicate group", async ({ page }) => {
  const duplicateSpoolio = {
    name: "spoolio-duplicates.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: [
          {
            id: "spoolio-dup-1",
            type: "PLA",
            brand: "Example",
            colorName: "Blue",
            colorHex: "#1769AA",
            weightTotal: 1000,
            weightRemaining: 900,
          },
          {
            id: "spoolio-dup-2",
            type: "PLA",
            brand: "Example",
            colorName: "Blue",
            colorHex: "#1769AA",
            weightTotal: 1000,
            weightRemaining: 900,
          },
        ],
      }),
    ),
  };

  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles(duplicateSpoolio);
  await expect(page.getByText("1 service · 2 spools")).toBeVisible();

  await page.goto(`${APP_URL}#/insights`);
  const groups = page.getByRole("list", { name: "Possible duplicates" });
  await expect(groups.getByRole("listitem").first()).toBeVisible();

  await groups.getByRole("button", { name: /^Different spools:/ }).click();
  await expect(groups).toHaveCount(0);
  await expect(page.getByText("No likely duplicates within a service.")).toBeVisible();
});
