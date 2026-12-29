import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { APP_URL } from "./app-url";

/** Three synthetic Spoolio spools: one well stocked, one nearly empty, one half used. */
const spoolio = {
  name: "spoolio-export.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      version: 1,
      filaments: [
        {
          id: "spoolio-1",
          type: "PLA",
          brand: "Example",
          colorName: "Blue",
          colorHex: "#1769AA",
          weightTotal: 1000,
          weightRemaining: 900,
        },
        {
          id: "spoolio-2",
          type: "PETG",
          brand: "Example",
          colorName: "Orange",
          finish: "Matte",
          nozzleTempMin: 210,
          nozzleTempMax: 230,
          bedTempMin: 60,
          colorHex: "#FF8800",
          weightTotal: 1000,
          weightRemaining: 50,
        },
        {
          id: "spoolio-3",
          type: "PLA",
          brand: "Other",
          colorName: "Grey",
          colorHex: "#888888",
          weightTotal: 1000,
          weightRemaining: 400,
        },
      ],
    }),
  ),
};

async function loadInventory(page: Page): Promise<void> {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles(spoolio);
  await expect(page.getByText("1 service · 3 spools")).toBeVisible();
  await page.goto(`${APP_URL}#/inventory`);
  await expect(page.getByRole("table").getByRole("link", { name: "Blue" })).toBeVisible();
}

const bodyRows = (page: Page) => page.getByRole("table").locator("tbody tr");

test("a shared view replaces the current filters while Inventory is already open", async ({
  page,
}) => {
  await loadInventory(page);
  const source = page.getByRole("combobox", { name: "Filter by source" });
  await source.selectOption("spoolio");
  await page.getByRole("searchbox", { name: "Search spools" }).fill("blue");
  await expect(bodyRows(page)).toHaveCount(1);

  const params = new URLSearchParams({
    view: Buffer.from(JSON.stringify({ v: 1, s: "orange" })).toString("base64url"),
  });
  await page.goto(`${APP_URL}#/inventory?${params}`);
  await expect(page.getByRole("searchbox", { name: "Search spools" })).toHaveValue("orange");
  await expect(source).toHaveValue("");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(bodyRows(page).first()).toContainText("Orange");
  await expect(page).toHaveURL(/#\/inventory$/);
});

test("the inventory table sorts, filters low stock, switches units and chooses columns", async ({
  page,
}) => {
  await loadInventory(page);

  const remaining = page.getByRole("columnheader", { name: /Remaining/ });
  await remaining.getByRole("button").click();
  await expect(remaining).toHaveAttribute("aria-sort", "ascending");
  await expect(bodyRows(page).first()).toContainText("Orange");
  await remaining.getByRole("button").click();
  await expect(remaining).toHaveAttribute("aria-sort", "descending");
  await expect(bodyRows(page).first()).toContainText("Blue");

  const lowOnly = page.getByRole("button", { name: "Running low (1)" });
  await lowOnly.click();
  await expect(lowOnly).toHaveAttribute("aria-pressed", "true");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(bodyRows(page).first()).toContainText("Low");

  await page.getByRole("combobox", { name: "Low-stock threshold" }).selectOption("50");
  await expect(page.getByRole("button", { name: "Running low (2)" })).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Running low (2)" }).click();
  await expect(bodyRows(page)).toHaveCount(3);

  await page.getByRole("radio", { name: "Ounces" }).check();
  await expect(bodyRows(page).first()).toContainText("oz");
  await page.getByRole("radio", { name: "Grams" }).check();
  await expect(bodyRows(page).first()).toContainText("900 g");

  await page.getByText("Columns", { exact: true }).click();
  const chooser = page.getByRole("region", { name: "Columns" });
  await chooser.getByRole("checkbox", { name: "Linked to" }).uncheck();
  await expect(page.getByRole("columnheader", { name: "Linked to" })).toHaveCount(0);
  await expect(chooser.getByRole("checkbox", { name: "Name" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(chooser).toBeHidden();

  await page.reload();
  await expect(page.getByRole("columnheader", { name: "Linked to" })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: /Remaining/ })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
});

test("a spool's details open in a dialog that links to Sync and returns focus", async ({
  page,
}) => {
  await loadInventory(page);
  const details = page.getByRole("button", { name: /^Details for Orange/ });
  await details.click();
  const dialog = page.getByRole("dialog", { name: "Example PETG Orange" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Fields by service" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Review in Sync" })).toHaveAttribute(
    "href",
    "#/review?spool=spoolio%3Aspoolio-2",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(details).toBeFocused();

  await details.click();
  await page.getByRole("button", { name: "Close spool details" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("the inventory drawer stages one eligible record in the Health preview", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP_URL + "#/load");
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: ["Blue", "Orange"].map((colorName) => ({
          id: colorName.toLowerCase(),
          brand: "Example",
          type: "PLA",
          colorName,
          weightTotal: 1000,
        })),
      }),
    ),
  });
  await expect(page.getByText("1 service · 2 spools")).toBeVisible();
  await page.getByRole("link", { name: "Back to inventory" }).click();
  const details = page.getByRole("button", { name: /^Details for Blue/ });
  const dialog = page.getByRole("dialog", { name: "Example PLA Blue" });
  await details.click();
  const weight = dialog.getByRole("spinbutton", { name: "Remaining weight (g)" });
  await expect(dialog.getByRole("textbox", { name: "Location" })).toHaveCount(0);
  await weight.fill("1001");
  await dialog.getByRole("button", { name: "Stage weight" }).click();
  await expect(dialog.getByRole("link", { name: "Preview fixes" })).toHaveCount(0);
  await weight.fill("0");
  await dialog.getByRole("button", { name: "Stage weight" }).click();
  await expect(dialog.getByRole("link", { name: "Preview fixes" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(details).toBeFocused();
  await page.reload();
  await details.click();
  await expect(dialog.getByText(/0 g staged/)).toBeVisible();
  await dialog.getByRole("link", { name: "Preview fixes" }).click();
  await expect(page.getByRole("heading", { name: "Preview health fixes" })).toBeVisible();
  await expect(page.getByText("1 of 1 changes included")).toBeVisible();
  await expect(page.getByRole("group", { name: /Example PLA Blue/ })).toBeVisible();
  await expect(page.getByRole("group", { name: /Example PLA Orange/ })).toHaveCount(0);
});

test("the drawer shares staged shelf corrections with Health", async ({ page }) => {
  await page.goto(APP_URL + "#/load");
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolman.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        {
          id: 1,
          location: null,
          initial_weight: 1000,
          remaining_weight: 450,
          filament: { id: 1, name: "Blue", material: "PLA", vendor: { id: 1, name: "Example" } },
        },
      ]),
    ),
  });
  await page.getByRole("button", { name: /^Spoolman 1 spool/ }).click();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await page.getByRole("link", { name: "Back to inventory" }).click();
  await page.getByRole("button", { name: /^Details for Blue/ }).click();
  const dialog = page.getByRole("dialog", { name: "Example PLA Blue" });
  const shelf = dialog.getByRole("textbox", { name: "Location" });
  await shelf.fill("   ");
  await dialog.getByRole("button", { name: "Stage location" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Enter a value to stage this fix.");
  await shelf.fill("  Shelf B  ");
  await dialog.getByRole("button", { name: "Stage location" }).click();
  await expect(dialog.getByText("Location · Shelf B staged")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: "Preview batch" }).click();
  await expect(page.getByRole("checkbox", { name: /Location: .* → Shelf B/ })).toBeChecked();
});

test("the current view and every spool download as CSV with a byte-order mark", async ({
  page,
}) => {
  await loadInventory(page);
  await page.getByRole("searchbox", { name: "Search spools" }).fill("orange");
  await expect(bodyRows(page)).toHaveCount(1);

  const viewDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Export view (CSV)" }).click();
  const view = await viewDownload;
  expect(view.suggestedFilename()).toMatch(/^spoolsync-view-\d{4}-\d{2}-\d{2}\.csv$/);
  const viewText = await readFile((await view.path())!, "utf8");
  expect(viewText.startsWith("\uFEFF")).toBe(true);
  expect(viewText.trim().split(/\r\n/)).toHaveLength(2);
  const [header, orange] = viewText.trim().split(/\r\n/);
  expect(orange!.split(",")[header!.split(",").indexOf("finish")]).toBe("Matte");

  const jsonDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Export view (JSON)" }).click();
  const jsonFile = await jsonDownload;
  const json = JSON.parse(await readFile((await jsonFile.path())!, "utf8"));
  expect(json.spools).toEqual([
    expect.objectContaining({
      name: "Orange",
      nozzleTempMin: 210,
      nozzleTempMax: 230,
      bedTempMin: 60,
      bedTempMax: null,
    }),
  ]);

  const allDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Download all as CSV" }).click();
  const all = await allDownload;
  expect(all.suggestedFilename()).toMatch(/^spoolsync-inventory-\d{4}-\d{2}-\d{2}\.csv$/);
  const allText = await readFile((await all.path())!, "utf8");
  expect(allText.startsWith("\uFEFF")).toBe(true);
  expect(allText.trim().split(/\r\n/)).toHaveLength(4);
});

test("saved views, custom low-stock rules and the reorder list", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(APP_URL).origin,
  });
  await loadInventory(page);

  await page.getByRole("combobox", { name: "Filter by material" }).selectOption("PLA");
  await expect(bodyRows(page)).toHaveCount(2);
  await page.getByText("Saved views and more filters", { exact: true }).click();
  await page.getByRole("textbox", { name: "View name" }).fill("PLA only");
  await page.getByRole("button", { name: "Save as new view" }).click();
  await expect(page.getByText('Saved "PLA only".')).toBeVisible();

  await page.locator(".views").getByRole("button", { name: "Clear filters" }).click();
  await expect(bodyRows(page)).toHaveCount(3);
  await page
    .getByRole("combobox", { name: "View", exact: true })
    .selectOption({ label: "PLA only" });
  await expect(bodyRows(page)).toHaveCount(2);

  await page.getByRole("combobox", { name: "Group spools" }).selectOption("vendor");
  await expect(page.locator("tr.group-row").first()).toHaveText("Example (1)");
  await expect(page.getByText('"PLA only" has unsaved changes.')).toBeVisible();

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete view" }).click();
  await expect(page.getByText('Deleted "PLA only".')).toBeVisible();

  await page.getByRole("button", { name: "Custom rules" }).click();
  const rules = page.getByRole("region", { name: "Custom thresholds" });
  await rules.getByRole("combobox", { name: "Rule scope" }).selectOption("materials");
  await rules.getByRole("combobox", { name: "Material" }).selectOption({ label: "PLA" });
  await rules.getByRole("combobox", { name: "Low-stock percentage" }).selectOption("50");
  await rules.getByRole("button", { name: "Add rule" }).click();
  await expect(rules.getByText("Threshold rule saved.")).toBeVisible();
  await expect(rules.getByRole("combobox", { name: "Threshold for PLA" })).toHaveValue("50");
  await expect(page.getByRole("button", { name: "Running low (2)" })).toBeVisible();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Copy reorder list" }).click();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeFocused();
  await expect(page.getByText("Copied 2 spools to reorder.")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Running low (2):");
});

test("weight filters apply the current input and can be cleared outside saved views", async ({
  page,
}) => {
  await loadInventory(page);
  await page.getByRole("combobox", { name: "Filter by source" }).selectOption("spoolio");
  await page.getByText("Saved views and more filters", { exact: true }).click();
  await page.getByRole("textbox", { name: "Left at least (g)" }).fill("500");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(bodyRows(page).first()).toContainText("Blue");
  await page.getByText("Saved views and more filters", { exact: true }).click();
  await page.locator(".summary-row").getByRole("button", { name: "Clear filters" }).click();
  await expect(bodyRows(page)).toHaveCount(3);
  await expect(page.getByRole("combobox", { name: "Filter by source" })).toHaveValue("");
});

test("the inventory tools fit a narrow phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadInventory(page);
  const exportMenu = page.getByRole("button", { name: "Export", exact: true });
  await expect(exportMenu).toBeHidden();
  await page.getByRole("button", { name: "Table tools" }).click();
  await expect(exportMenu).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: /^Details for Blue/ }).click();
  await expect(page.getByRole("dialog", { name: "Example PLA Blue" })).toBeVisible();
});

test("row watch, Escape search clear, and drawer Workshop handoff work together", async ({
  page,
}) => {
  await loadInventory(page);
  const search = page.getByRole("searchbox", { name: "Search spools" });
  await search.fill("Orange");
  await expect(bodyRows(page)).toHaveCount(1);
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(bodyRows(page)).toHaveCount(3);

  const watchOrange = page.getByRole("button", { name: "Watch Orange" });
  await watchOrange.click();
  await expect(watchOrange).toHaveAttribute("aria-pressed", "true");

  // Click the row cell (outside buttons/links) to open the drawer.
  await page.getByRole("cell", { name: "PETG" }).click();
  const dialog = page.getByRole("dialog", { name: "Example PETG Orange" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Watch/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await dialog.getByRole("link", { name: "Workshop" }).click();
  await expect(page.getByRole("heading", { name: "Workshop" })).toBeVisible();
  await expect(page.locator(".chosen")).toContainText("Orange");
});

test("SpoolDrawer marks a suggested candidate as different spools", async ({ page }) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories.")).toBeVisible();
  await page.getByRole("link", { name: "Back to inventory" }).click();

  await page
    .getByRole("button", { name: /^Details for/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const markDifferent = dialog.getByRole("button", { name: /^Different spools:/ }).first();
  await expect(markDifferent).toBeVisible();
  await markDifferent.click();
  await expect(dialog.getByText("Marked as different spools.")).toBeVisible();
});

test("empty Inventory loads sample inventories and reports unloaded scan codes", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/inventory`);
  await page.getByRole("button", { name: "Try sample inventories" }).click();
  await expect(page.getByRole("table")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search spools" });
  await search.fill("spoolman:99999");
  await search.press("Enter");
  await expect(page.getByText("No loaded spool matches this search.")).toBeVisible();
});

test("SpoolDrawer Print labels renders a label sheet cleanly in screen and print media", async ({
  page,
}) => {
  await loadInventory(page);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = "1";
    };
  });

  await page.getByRole("button", { name: /^Details for Blue/ }).click();
  const dialog = page.getByRole("dialog", { name: "Example PLA Blue" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: /^Print labels:/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "1");

  const sheet = page.locator("body > .workshop-label-sheet");
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toHaveAttribute("data-labels", "1");
  await expect(sheet).toBeHidden();

  await page.emulateMedia({ media: "print" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("article", { name: "Label for Example PLA Blue" })).toBeVisible();
  await expect(dialog).toBeHidden();

  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => dispatchEvent(new Event("afterprint")));
  await expect(sheet).toHaveCount(0);
  await expect(dialog).toBeVisible();
});

test("the Health reorder list groups by brand and downloads a CSV", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadInventory(page);
  await page.goto(`${APP_URL}#/tools`);
  const reorder = page.getByRole("region", { name: "Running low", exact: true }).first();
  await expect(reorder.getByRole("heading", { level: 3 }).first()).toBeVisible();
  await expect(reorder.getByRole("link", { name: /^Search .+ filament$/ }).first()).toHaveAttribute(
    "href",
    /^https:\/\/www\.spoolsync\.com\/go\//,
  );
  // Every shop for a spool is offered, so a maker's store does not hide the general ones.
  await expect(reorder.getByRole("link", { name: /^Search Amazon for / }).first()).toHaveAttribute(
    "href",
    /\/go\/amazon\//,
  );
  const download = page.waitForEvent("download");
  await reorder.getByRole("button", { name: "Download shopping list (CSV)" }).click();
  expect((await download).suggestedFilename()).toMatch(/^spoolsync-reorder-.+\.csv$/);

  const notifications = page.getByRole("region", { name: "Notifications" });
  const toast = notifications
    .getByRole("status")
    .filter({ hasText: "Downloaded spoolsync-reorder" });
  await expect(toast).toBeInViewport({ ratio: 0.99 });
  await expect(notifications).toHaveCSS("position", "fixed");
  await expect(notifications).toHaveCSS("bottom", "72px");
  await toast.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(toast).toBeHidden();
});

test("Settings links to support, legal pages, and source", async ({ page }) => {
  await page.goto(`${APP_URL}#/settings`);
  const about = page.getByRole("region", { name: "About", exact: true });
  await expect(about.getByRole("link", { name: "Support us on Ko-fi" })).toHaveAttribute(
    "href",
    "https://ko-fi.com/spool_sync",
  );
  await expect(about.getByRole("link", { name: "Privacy and affiliate links" })).toHaveAttribute(
    "href",
    "https://www.spoolsync.com/privacy",
  );
});
