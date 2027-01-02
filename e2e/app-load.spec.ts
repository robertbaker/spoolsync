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

const unknownSheet = {
  name: "workshop-shelf.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(
    "Shelf maker,Plastic kind,Shade words,Left over\nExample Works,PETG,Signal red,640\nExample Works,PLA,Night blue,250\n",
  ),
};

test("an unrecognised CSV can be mapped and loaded as a Spoolman file", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles(unknownSheet);
  await expect(page.getByText(/No supported inventory format was detected/)).toBeVisible();
  await page.getByRole("button", { name: "Map columns…" }).click();

  const dialog = page.getByRole("dialog", { name: "Map columns" });
  await expect(dialog.getByText("workshop-shelf.csv: 2 rows, 4 columns")).toBeVisible();
  await dialog.getByLabel("Shelf maker").selectOption({ label: "Brand" });
  await dialog.getByLabel("Plastic kind").selectOption({ label: "Material" });
  await dialog.getByLabel("Shade words").selectOption({ label: "Color name" });
  await dialog.getByLabel("Left over").selectOption({ label: "Remaining weight" });
  await expect(dialog.getByText(/2 of 2 rows would load/)).toBeVisible();
  await dialog.getByRole("button", { name: "Load as Spoolman file" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText("Columns mapped and loaded as a Spoolman file.")).toBeVisible();
  await expect(page.getByText("1 service · 2 spools")).toBeVisible();
  const preview = page.locator(".file-preview");
  await preview.getByRole("button", { name: /^Preview/ }).click();
  await expect(preview.getByText("Example Works PETG Signal red")).toBeVisible();
  await expect(preview.getByText("640 g left")).toBeVisible();
});

test("a service's own picker loads its file and the last file is remembered", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByRole("button", { name: "Supported export formats" }).click();
  const formats = page.getByRole("region", { name: "Supported export formats" });

  await formats.getByRole("searchbox").fill("spoolio");
  await expect(formats.getByText(/^1 of \d+ shown$/)).toBeVisible();
  await formats.getByRole("button", { name: "How to export from Spoolio" }).click();
  await expect(formats.getByText(/On spoolio\.net, open Settings/)).toBeVisible();
  await expect(formats.getByLabel("Choose Spoolio export file")).toHaveAttribute(
    "accept",
    /\.json/,
  );
  await formats.getByLabel("Choose Spoolio export file").setInputFiles(spoolio);
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();

  await page.getByRole("button", { name: "Unload Spoolio inventory" }).click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
  const history = page.getByRole("region", { name: "Files you used last time" });
  await expect(history.getByText("spoolio-export.json")).toBeVisible();
  await history.getByRole("button", { name: "Forget the last Spoolio file" }).click();
  await expect(history).toHaveCount(0);

  // Recently used services are listed first on the next visit.
  await page.reload();
  await page.getByRole("button", { name: "Supported export formats" }).click();
  await expect(
    page
      .getByRole("region", { name: "Supported export formats" })
      .locator(".service-list > li")
      .first(),
  ).toContainText("Spoolio");
});

test("auto-fetch reloads a connected service on open and skips a loaded one", async ({ page }) => {
  let requests = 0;
  await page.route("http://bambuddy.test:8000/**", async (route) => {
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    if (new URL(route.request().url()).pathname === "/api/v1/spoolman/inventory/spools")
      return route.fulfill({ status: 400, headers: cors });
    requests++;
    await route.fulfill({
      status: 200,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: 41,
            material: "PETG",
            brand: "Example Brand",
            color_name: "Yellow",
            label_weight: 1000,
            weight_used: 125,
          },
        ],
      }),
    });
  });

  await page.goto(`${APP_URL}#/load`);
  await page.getByRole("button", { name: "Bambuddy", exact: true }).click();
  const panel = page.getByRole("region", { name: "Connect to Bambuddy" });
  await panel.getByLabel("Bambuddy server address").fill("http://bambuddy.test:8000");
  await panel.getByLabel("API key", { exact: true }).fill("test-key");
  await panel.getByRole("button", { name: "Fetch spools" }).click();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  const afterManual = requests;

  const autoFetch = page.getByLabel("Fetch connected services when this page opens");
  await expect(autoFetch).not.toBeChecked();
  await autoFetch.check();

  // Already loaded: opening Load again does not contact the server.
  await page.reload();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await expect(autoFetch).toBeChecked();
  expect(requests).toBe(afterManual);

  // Unloaded and connected: opening Load fetches it again.
  await page.getByRole("button", { name: "Unload Bambuddy inventory" }).click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
  await page.reload();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  expect(requests).toBeGreaterThan(afterManual);
});

test("Unload all services clears loaded inventories and rejects an unfinished fetch", async ({
  page,
}) => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "*",
  };
  await page.route("http://bambuddy.test:8000/**", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    if (new URL(route.request().url()).pathname === "/api/v1/spoolman/inventory/spools")
      return route.fulfill({ status: 400, headers: cors });
    started.resolve();
    await release.promise;
    await route.fulfill({
      headers: cors,
      json: { items: [{ id: 41, material: "PETG", brand: "Example", label_weight: 1000 }] },
    });
  });
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories.")).toBeVisible();
  await page.getByRole("button", { name: "Bambuddy", exact: true }).click();
  const panel = page.getByRole("region", { name: "Connect to Bambuddy" });
  await panel.getByLabel("Bambuddy server address").fill("http://bambuddy.test:8000");
  await panel.getByLabel("API key", { exact: true }).fill("test-key");
  await panel.getByRole("button", { name: "Fetch spools" }).click();
  try {
    await started.promise;
    await page.getByRole("button", { name: "Unload all services" }).click();
  } finally {
    release.resolve();
  }
  await expect(panel.getByRole("status")).toContainText("The inventory changed during this fetch.");
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
});

test("LoadScreen shows per-service export hints for empty inventory targets and other connections", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load`);

  await page.getByLabel("Start an empty inventory").selectOption("spoolio");
  await expect(page.getByText(/On spoolio\.net, open Settings and export your data/)).toBeVisible();

  await page.getByRole("button", { name: "Bambuddy", exact: true }).click();
  await expect(page.getByText(/Fetch directly with your Bambuddy API key/)).toBeVisible();
});
