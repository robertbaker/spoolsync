import { expect, test, type Download, type Page } from "@playwright/test";

import { APP_URL } from "./app-url";

/**
 * Loads the app's sample inventories (Spoolio and FilaMeter, three suggested pairs), then opens
 * Sync.
 */
async function openSampleReview(page: Page): Promise<void> {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories.")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main" })
    .filter({ visible: true })
    .getByRole("link", { name: "Sync", exact: true })
    .click();
  await expect(page).toHaveURL(/#\/review$/);
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
}

const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test("sample review copies the demo link, answers every match in bulk, and resets the answers", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSampleReview(page);

  await expect(page.getByRole("heading", { name: "You are looking at sample data" })).toBeVisible();
  await page.getByRole("button", { name: "Copy demo link" }).click();
  await expect(page.getByText("Demo link copied.")).toBeVisible();
  expect(await clipboard(page)).toBe(`${new URL(APP_URL).origin}/#/load?sample=1`);

  const allSame = page.getByRole("button", { name: "All 3 are the same spool" });
  await allSame.click();
  // The first click only arms the bulk answer; nothing is answered yet.
  await expect(page.getByRole("button", { name: "Click again to confirm 3 pairs" })).toBeVisible();
  await expect(page.getByText("3 possible matches to review")).toBeVisible();
  await page.getByRole("button", { name: "Click again to confirm 3 pairs" }).click();
  await expect(page.getByText("Confirmed 3 possible matches.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toHaveCount(0);
  await expect(
    page.getByText(/You have answered 3 possible matches \(3 same, 0 different\)/),
  ).toBeVisible();

  // A bulk answer is one undoable step.
  await page.getByRole("button", { name: "Undo Sync change" }).click();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  await page.getByRole("button", { name: "Redo Sync change" }).click();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toHaveCount(0);

  await page.getByRole("button", { name: "Reset my match answers" }).click();
  await expect(page.getByText("Forgot 3 match answers.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset my match answers" })).toHaveCount(0);

  // Printing leaves the controls out.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Review one at a time" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("button", { name: "Clear sample data" }).click();
  await expect(page).toHaveURL(/#\/load$/);
  await expect(page.getByRole("button", { name: "Try sample inventories" })).toBeVisible();
});

test("the one-at-a-time review steps through pairs with keys, skips, undoes, and fits a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSampleReview(page);

  await page.getByRole("button", { name: "Review one at a time" }).click();
  const heading = page.getByRole("heading", { name: /^Match \d of 3|^No matches left/ });
  await expect(heading).toHaveText(/Match 1 of 3/);
  await expect(heading).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.keyboard.press("n");
  await expect(heading).toHaveText(/Match 2 of 3\s*1 skipped/);
  await page.keyboard.press("s");
  await expect(heading).toHaveText(/Match 3 of 3/);
  await page.keyboard.press("d");
  await expect(heading).toHaveText(/No matches left to look at/);
  await expect(
    page.getByText("You skipped the remaining 1 match. They are still pending."),
  ).toBeVisible();

  await page.keyboard.press("z");
  await expect(heading).toHaveText(/Match 3 of 3/);
  await page.getByRole("button", { name: "Different spools" }).click();
  await page.getByRole("button", { name: "Review skipped again" }).click();
  await expect(heading).toHaveText(/Match 1 of 3/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Review one at a time" })).toBeFocused();
  await expect(page.getByText("1 possible matches to review")).toBeVisible();
});

test("bulk resolution and bulk edits feed the plan, which copies as text and a CLI command and downloads every file", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSampleReview(page);
  await page.getByRole("button", { name: "All 3 are the same spool" }).click();
  await page.getByRole("button", { name: "Click again to confirm 3 pairs" }).click();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toHaveCount(0);

  await page.getByText("Resolve in bulk", { exact: true }).click();
  await page.getByRole("button", { name: "Take Spoolio's values" }).click();
  await expect(page.getByText("Applied Spoolio's values across conflicts.")).toBeVisible();
  await page.getByRole("button", { name: "Add all missing to FilaMeter" }).click();
  await page.getByRole("button", { name: "Add all missing to Spoolio" }).click();

  await page.getByText("Bulk edit", { exact: true }).click();
  await page.getByRole("button", { name: "Select all matching" }).click();
  await expect(page.getByText("5 selected")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /for bulk edit/ })).toHaveCount(5);
  await page.locator("#bulk-edit-location").fill("Shelf A");
  await page.getByRole("button", { name: "Add edit to selected" }).click();
  await expect(page.getByText(/^Bulk edit added to 5 spools\./)).toBeVisible();

  await expect(page.getByRole("region", { name: "Sync progress" })).toContainText(
    /changes? ready across 2 services/,
  );
  await page.getByRole("button", { name: "Review plan", exact: true }).click();
  await expect(page).toHaveURL(/#\/apply$/);

  await page.getByRole("button", { name: "Copy plan summary" }).click();
  await expect(page.getByText("Plan summary copied.")).toBeVisible();
  const summary = await clipboard(page);
  expect(summary).toMatch(/^SpoolSync plan: \d+ changes\r?\n/);
  expect(summary).toContain("- Spoolio: ");
  expect(summary).toContain("- FilaMeter: ");

  await page.getByRole("button", { name: "Copy equivalent CLI command" }).click();
  await expect(page.getByText(/^CLI command copied/)).toBeVisible();
  const command = await clipboard(page);
  expect(command).toContain("spoolsync \\");
  expect(command).toContain("--spoolio '<spoolio-export-file>'");
  expect(command).toContain("--filameter '<filameter-export-file>'");
  expect(command).not.toMatch(/token|password/i);

  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Download every changed file (2)" }).click();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads.map((download) => download.suggestedFilename()).toSorted()).toEqual([
    expect.stringMatching(/^filameter-spoolsync-\d{4}-\d{2}-\d{2}\./),
    expect.stringMatching(/^spoolio-spoolsync-\d{4}-\d{2}-\d{2}\./),
  ]);
  await expect(page.getByRole("button", { name: "Download every changed file (2)" })).toBeEnabled();
});

test("empty Sync loads sample data directly and persists the selected filter", async ({ page }) => {
  await page.goto(`${APP_URL}#/review`);
  await page.getByRole("button", { name: "Try sample inventories" }).click();
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  await expect(page.locator(".review-steps")).toBeVisible();

  const filter = page.getByRole("combobox", { name: "Filter spool groups" });
  await filter.selectOption("open");
  await expect(filter).toHaveValue("open");

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Filter spool groups" })).toHaveValue("open");
});
