import { expect, test } from "@playwright/test";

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

const spoolApp = {
  name: "spool-backup.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      version: "1.6",
      backupFormat: "json",
      spools: [
        {
          id: "spool-1",
          brand: "Example",
          materialType: "PLA",
          colourName: "Blue",
          colourHex: "#1769AA",
        },
      ],
    }),
  ),
};

test("the dedicated app loads two sources and requires approval before merging a suggested match", async ({
  page,
}) => {
  await page.goto("/app/");
  await expect(page.getByRole("heading", { name: "Load inventories" })).toBeVisible();
  await expect(page).toHaveTitle("Inventory · SpoolSync");

  await page.getByLabel("Choose inventory export files").setInputFiles([spoolio, spoolApp]);
  await expect(page.getByText("2 services · 2 spools")).toBeVisible();
  await page.getByRole("link", { name: /Review differences/ }).click();

  await expect(page).toHaveURL(/#\/review$/);
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  const groups = page
    .getByRole("navigation", { name: "Spool groups" })
    .locator(".review-list")
    .getByRole("button");
  await expect(groups).toHaveCount(2);

  await page.getByRole("button", { name: "Confirm match" }).click();
  await expect(groups).toHaveCount(1);
  await expect(page.getByText("0 possible matches to review")).toBeVisible();
});

test("the local app tests, fetches, and forgets a Spoolman inventory", async ({ page }) => {
  const spool = {
    id: 41,
    registered: "2026-01-01T00:00:00Z",
    filament: {
      id: 15,
      name: "Midnight PLA",
      material: "PLA",
      density: 1.24,
      diameter: 1.75,
      weight: 1000,
      color_hex: "1a1a1a",
      vendor: { id: 7, name: "Example Filaments", empty_spool_weight: 193 },
    },
    remaining_weight: 640,
    initial_weight: 1000,
    used_weight: 360,
    archived: false,
  };

  await page.route("http://spoolman.test:7912/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith("/info")
      ? { version: "0.23.0" }
      : url.pathname.endsWith("/spool")
        ? [spool]
        : { status: "ok" };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "http://127.0.0.1:4324" },
      body: JSON.stringify(body),
    });
  });

  await page.goto("/app/");
  await page.getByLabel("Spoolman server address").fill("http://spoolman.test:7912");
  await page.getByRole("button", { name: "Test and save connection" }).click();
  await expect(page.getByRole("heading", { name: "Connected to Spoolman 0.23.0" })).toBeVisible();
  await page.getByRole("button", { name: "Fetch spools" }).click();
  await expect(page.getByText("Loaded 1 spool from Spoolman.")).toBeVisible();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await page.reload();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Spoolman" })).toBeVisible();
  await page.getByRole("button", { name: "Forget connection" }).click();
  await expect(
    page.getByRole("heading", { name: "Forget this Spoolman connection?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Forget connection" }).click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
});

test("review lists expose every suggestion and group, with counts reset after searching", async ({
  page,
}) => {
  const spoolio = {
    name: "large-spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: [
          ...Array.from({ length: 9 }, (_, index) => ({
            id: `pair-a-${index}`,
            type: "PLA",
            brand: `Match Brand ${index}`,
            colorName: `Pair spool ${index}`,
            colorHex: "#1A1A1A",
            diameter: 1.75,
            weightTotal: 1000,
            weightRemaining: 400,
          })),
          ...Array.from({ length: 81 }, (_, index) => ({
            id: `extra-${index}`,
            type: "PETG",
            brand: `Extra Brand ${index}`,
            colorName: `Batch spool ${index}`,
            colorHex: `#${(index + 1).toString(16).padStart(6, "0")}`,
            diameter: 1.75,
            weightTotal: 1000,
            weightRemaining: 400,
          })),
        ],
      }),
    ),
  };
  const spoolApp = {
    name: "large-spool-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: "1.6",
        backupFormat: "json",
        spools: Array.from({ length: 9 }, (_, index) => ({
          id: `pair-b-${index}`,
          brand: `Match Brand ${index}`,
          materialType: "PLA",
          colourName: `Pair variant ${index}`,
          colourHex: "#1A1A1A",
        })),
      }),
    ),
  };

  await page.goto("/app/");
  await page.getByLabel("Choose inventory export files").setInputFiles([spoolio, spoolApp]);
  await expect(page.getByText("2 services · 99 spools")).toBeVisible();
  await page.getByRole("link", { name: /Review differences/ }).click();

  const suggestions = page.locator(".suggestions article");
  await expect(suggestions).toHaveCount(8);
  await expect(page.getByText("Showing 8 of 9 possible matches.")).toBeVisible();
  await page.getByRole("button", { name: "Show all 9", exact: true }).click();
  await expect(suggestions).toHaveCount(9);

  const groups = page.locator(".review-list").getByRole("button");
  await expect(groups).toHaveCount(80);
  await expect(page.getByText("Showing 80 of 99 spool groups.")).toBeVisible();
  await page.getByRole("button", { name: "Show all 99", exact: true }).click();
  await expect(groups).toHaveCount(99);

  // Search returns to the default window, even after Show all was used.
  await page.getByRole("searchbox", { name: "Search spool groups" }).fill("Batch spool");
  await expect(groups).toHaveCount(80);
  await expect(page.getByText("Showing 80 of 81 spool groups matching your search.")).toBeVisible();
  await page.getByRole("button", { name: "Show all 81", exact: true }).click();
  await expect(groups).toHaveCount(81);
});
