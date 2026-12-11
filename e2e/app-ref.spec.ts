import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { APP_URL } from "./app-url";

// Runs the app against the personal exports in `.ref/` (never committed). Skipped where the folder
// is absent, such as CI. Each file is loaded on its own; nothing here asserts on private content,
// only that every export loads, every screen renders, and nothing throws.
const REF = resolve(import.meta.dirname, "..", ".ref");
const FILES = [
  "spoolman.json",
  "spoolman.csv",
  "spoolio-export-2026-10-19.json",
  "spoolstockExport.csv",
  "tigertag-1792437802269.json",
  "tigertag-inventory-2026-10-27.ttag",
  "my-spools-hueforge.csv",
  "3dfilamentprofiles.csv",
].filter((name) => existsSync(resolve(REF, name)));

test.skip(FILES.length === 0, "No personal exports in .ref/");

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/** Files two services could have exported are loaded as the service they really came from. */
const AMBIGUOUS: Record<string, string> = {
  "spoolman.json": "Spoolman",
  "3dfilamentprofiles.csv": "3DFilamentProfiles",
};

async function loadFiles(page: Page, names: string[]): Promise<void> {
  await page
    .getByLabel("Choose inventory export files")
    .setInputFiles(names.map((name) => resolve(REF, name)));
  for (const name of names) {
    const label = AMBIGUOUS[name];
    if (!label) continue;
    const row = page.getByRole("listitem").filter({ hasText: name });
    const choice = row.getByRole("button", { name: new RegExp(`^${label} \\d`) });
    // `isVisible` does not wait, so wait for the choice to appear; an unambiguous file never shows one.
    const shown = await choice.waitFor({ timeout: 15_000 }).then(
      () => true,
      () => false,
    );
    if (shown) await choice.click();
  }
}

const SCREENS = ["inventory", "insights", "review", "tools", "workshop", "settings"] as const;

for (const name of FILES) {
  test(`loads ${name} and every screen renders`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${APP_URL}#/load`);
    await loadFiles(page, [name]);
    await expect(page.getByText(/^Loaded \d+ spools?/).first()).toBeVisible({ timeout: 30_000 });

    for (const screen of SCREENS) {
      await page.goto(`${APP_URL}#/${screen}`);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText("Something went wrong");
    }
    expect(errors).toEqual([]);
  });
}

test("two real exports sync into a plan, view and download", async ({ page }) => {
  test.skip(
    !FILES.includes("spoolman.json") || !FILES.includes("spoolio-export-2026-10-19.json"),
    "Needs a Spoolman and a Spoolio export",
  );
  const errors = watchErrors(page);
  await page.goto(`${APP_URL}#/load`);
  await loadFiles(page, ["spoolman.json", "spoolio-export-2026-10-19.json"]);
  await expect(page.getByText(/^Loaded \d+ spools?/)).toHaveCount(2, { timeout: 30_000 });

  await page.goto(`${APP_URL}#/review`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await expect(page).toHaveURL(/#\/apply$/);
  await expect(page.getByRole("heading", { level: 1, name: "Apply changes" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download file" }).first().click();
  expect((await download).suggestedFilename()).toBeTruthy();

  await page.goto(`${APP_URL}#/insights`);
  await expect(page.getByRole("heading", { level: 2, name: "Data health" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the big Spoolman export works across the new tools", async ({ page }) => {
  test.skip(!FILES.includes("spoolman.json"), "Needs a Spoolman export");
  const errors = watchErrors(page);
  await page.goto(`${APP_URL}#/load`);
  await loadFiles(page, ["spoolman.json"]);
  await expect(page.getByText(/^Loaded \d+ spools?/).first()).toBeVisible({ timeout: 30_000 });

  // Inventory: sort, window and open a spool's details.
  await page.goto(`${APP_URL}#/inventory`);
  await page
    .getByRole("button", { name: /^Remaining/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Details" }).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // Insights: charts and the report.
  await page.goto(`${APP_URL}#/insights`);
  await expect(page.getByRole("heading", { level: 2, name: "Data health" })).toBeVisible();
  await page.getByText("View report").click();
  await expect(page.getByRole("region", { name: "Report preview" })).toBeVisible();

  // Health: the cleanup panel finds suggestions in real data without freezing the page.
  await page.goto(`${APP_URL}#/tools`);
  await page.getByRole("button", { name: "Clean up data" }).click();
  await expect(page.getByRole("button", { name: "Select all safe" })).toBeVisible({
    timeout: 30_000,
  });

  // Workshop: choose a spool and preview its label.
  await page.goto(`${APP_URL}#/workshop`);
  await expect(page.getByRole("heading", { level: 1, name: "Workshop" })).toBeVisible();
  expect(errors).toEqual([]);
});
