import { expect, test, type Page } from "@playwright/test";
import { encodeSnapshot } from "@spoolsync/core/core/reference/snapshot";

import { APP_URL } from "./app-url";

test("the reorder list shows a literal No brand vendor alongside unbranded spools", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: [
          {
            id: "named",
            brand: "No brand",
            type: "PLA",
            colorName: "Named Red",
            weightRemaining: 25,
          },
          { id: "blank", type: "PLA", colorName: "Blank Blue", weightRemaining: 25 },
        ],
      }),
    ),
  });
  await expect(page.getByRole("link", { name: /2 spools\b/ })).toBeVisible();
  await page.goto(`${APP_URL}#/tools`);
  const reorder = page.locator(".reorder");
  await expect(reorder.getByRole("heading", { name: "No brand (1)" })).toHaveCount(2);
  await expect(reorder.getByRole("link", { name: "PLA Named Red", exact: true })).toBeVisible();
  await expect(reorder.getByRole("link", { name: "PLA Blank Blue", exact: true })).toBeVisible();
});

const referenceCsv = {
  name: "reference.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(
    "brand,material,color_name,hex,diameter,density,nozzle_temp_min,nozzle_temp_max,spool_weight\n" +
      "Prusament,PLA,Galaxy Black,1A1A1A,1.75,1.24,205,225,201\n",
  ),
};

async function openHealthWithSample(page: Page): Promise<void> {
  // Built-in catalogs are read from the website; nothing here may reach a real service.
  await page.route("https://www.spoolsync.com/**", (route) => route.abort());
  await page.route("https://api.openfilamentdatabase.org/**", (route) => route.abort());
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText(/2 services · 8 spools/)).toBeVisible();
  await page.goto(`${APP_URL}#/tools`);
  await expect(page.getByRole("heading", { name: "Inventory health" })).toBeVisible();
}

const sessionList = (page: Page, key: string) =>
  page.evaluate((name) => JSON.parse(sessionStorage.getItem(name) ?? "[]") as unknown[], key);

test("cleanup suggestions are accepted, undone and kept for the Sync plan", async ({ page }) => {
  await openHealthWithSample(page);
  await page.getByRole("button", { name: "Clean up data" }).click();

  await expect(page.getByText("2 suggestions: 2 safe, 0 to review.")).toBeVisible();
  await expect(page.locator("[data-proposal]")).toHaveCount(2);
  await expect(page.locator('[data-proposal="spoolio:sample-spoolio-4#vendor"]')).toContainText(
    "eSUN",
  );

  await page.getByRole("button", { name: "Select all safe" }).click();
  await expect(page.getByText("2 accepted changes will appear in the plan on Apply")).toBeVisible();
  expect(await sessionList(page, "spoolsync:cleanup-accepted")).toHaveLength(2);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.getByText(/0 accepted, 0 rejected, 2 undecided/)).toBeVisible();
  expect(await sessionList(page, "spoolsync:cleanup-accepted")).toHaveLength(0);

  const row = page.locator('[data-proposal="filameter:sample-filameter-3#vendor"]');
  await row.getByRole("button", { name: "Reject" }).click();
  await expect(row.getByRole("button", { name: "Reject" })).toHaveAttribute("aria-pressed", "true");

  // Turning the vendor rule off removes its suggestions and is remembered as a preference.
  await page.getByText(/^Rules \(/).click();
  await page.getByRole("checkbox", { name: /Brand names/i }).uncheck();
  await expect(page.getByText("Nothing to clean up with the rules that are on.")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("spoolsync:cleanup-settings")),
  ).not.toBeNull();
});

test("cleanup panel fits a 390px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHealthWithSample(page);
  await page.getByRole("button", { name: "Clean up data" }).click();
  await expect(page.locator("[data-proposal]").first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a reference file fills missing values and the choice is kept for the plan", async ({
  page,
}) => {
  await openHealthWithSample(page);
  await page.getByRole("button", { name: "Reference data" }).click();
  await expect(page.getByLabel("Reference data from")).toHaveValue("file");

  await page.getByLabel("Reference file (JSON or CSV)").setInputFiles(referenceCsv);
  await expect(page.getByText("Read 1 filament from reference.csv.")).toBeVisible();
  await expect(page.getByText(/Reference file: 1 filament from reference\.csv/)).toBeVisible();

  const card = page.locator('[data-spool="spoolio:sample-spoolio-1"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText("Prusament PLA Galaxy Black");

  await page.getByRole("button", { name: "Fill all missing" }).click();
  await expect(page.getByText("2 accepted changes will appear in the plan on Apply")).toBeVisible();
  const accepted = await sessionList(page, "spoolsync:reference-accepted");
  expect(accepted).toHaveLength(2);

  // A barcode lookup with too few digits explains itself instead of guessing.
  await page.getByLabel("Look up a barcode").fill("123");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByText("Enter at least 6 digits.")).toBeVisible();

  await page.getByRole("button", { name: "Unload catalog" }).click();
  await expect(page.getByText(/2 accepted changes from an earlier visit are kept/)).toBeVisible();
});

test("built-in catalogs are read from the website's snapshot", async ({ page }) => {
  await openHealthWithSample(page);
  const snapshot = encodeSnapshot({
    providerId: "openfilamentdatabase",
    generatedAt: Date.now(),
    sourceToken: "e2e",
    source: "https://api.openfilamentdatabase.org/json/all.json",
    attribution: "Open Filament Database (openfilamentdatabase.org)",
    license: "MIT",
    skipped: 0,
    filaments: [
      {
        id: "ofd-galaxy-black",
        providerId: "openfilamentdatabase",
        providerLabel: "Open Filament Database",
        vendor: "Prusament",
        name: "PLA",
        material: "PLA",
        colorName: "Galaxy Black",
        colorHex: "1A1A1A",
        colorHexes: ["1A1A1A"],
        diameter: 1.75,
        density: 1.24,
        nozzleTempMin: 205,
        nozzleTempMax: 225,
        bedTempMin: 40,
        bedTempMax: 60,
        initialWeight: 1000,
        emptySpoolWeight: 201,
        price: null,
        barcode: null,
        url: null,
        sourceUrl: null,
        imageUrl: null,
        dryingTemp: null,
        dryingHours: null,
        buyLinks: [],
        attribution: "Open Filament Database (openfilamentdatabase.org)",
        license: "MIT",
      },
    ],
  });
  let requested = "";
  await page.route("https://www.spoolsync.com/reference/openfilamentdatabase.json", (route) => {
    requested = route.request().url();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: snapshot,
    });
  });

  await page.getByRole("button", { name: "Reference data" }).click();
  await page.getByLabel("Reference data from").selectOption("openfilamentdatabase");
  await page.getByRole("button", { name: "Fetch", exact: true }).click();
  await expect(page.getByText(/Used the copy built into SpoolSync \(1 filament/)).toBeVisible();
  expect(requested).toBe("https://www.spoolsync.com/reference/openfilamentdatabase.json");
  await expect(page.locator('[data-spool="spoolio:sample-spoolio-1"]')).toBeVisible();
});

test("accepted cleanups appear in the Apply plan", async ({ page }) => {
  await openHealthWithSample(page);
  await page.getByRole("button", { name: "Clean up data" }).click();
  await page.getByRole("button", { name: "Select all safe" }).click();
  await page.getByRole("link", { name: "Go to Apply" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Apply changes" })).toBeVisible();
  await page
    .getByRole("button", { name: /^View changes for / })
    .first()
    .click();
  await expect(page.getByText("eSUN").first()).toBeVisible();
});
