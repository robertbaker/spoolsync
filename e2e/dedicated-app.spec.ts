import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { createFakeSpoolman } from "@spoolsync/core/adapters/spoolman/fake-server";

import { SYNC_ROLLBACK_RESULTS_KEY } from "../apps/web/src/features/sync-history/history-storage";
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

test("a health finding opens a spool and stages a single-source correction for export", async ({
  page,
}) => {
  await page.goto(APP_URL);
  await page.getByRole("link", { name: "Add sources" }).click();
  await page.getByLabel("Choose inventory export files").setInputFiles(spoolio);
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await expect(page.getByRole("link", { name: "Check inventory" })).toHaveAttribute(
    "href",
    "#/tools",
  );
  await page.getByRole("link", { name: "Back to inventory" }).click();
  await expect(page.getByText("1 spool with issues")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add another source" })).toHaveAttribute(
    "href",
    "#/load",
  );
  const spools = page.getByRole("table");
  await expect(spools.getByRole("link", { name: "Blue" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search spools" }).fill("orange");
  await expect(page.getByText("No spools match these filters.")).toBeVisible();
  await page.getByRole("link", { name: "Check inventory", exact: true }).click();
  await page.getByRole("link", { name: "No remaining weight" }).click();
  await expect(page.getByRole("link", { name: "Clear filter: No remaining weight" })).toBeVisible();
  await spools.getByRole("link", { name: "Blue" }).click();
  await page.getByRole("spinbutton", { name: "Remaining weight (g)" }).fill("0");
  await page.getByRole("button", { name: "Stage weight" }).click();
  await expect(page.getByText("Remaining weight (g) staged.")).toBeVisible();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByText("View changes for Spoolio", { exact: true }).click();
  await expect(page.getByText(/Remaining \(g\): .* → 0/)).toBeVisible();
  await page.getByRole("checkbox", { name: /Remaining \(g\)/ }).uncheck();
  await expect(page.getByText("0 of 1 changes included")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download file" })).toBeDisabled();
  await page.getByRole("button", { name: "Back to review" }).click();
  await expect(page.getByRole("heading", { name: "Correct spool details" })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Remaining weight (g)" })).toHaveValue("0");
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByText("View changes for Spoolio", { exact: true }).click();
  const weight = page.getByRole("checkbox", { name: /Remaining \(g\)/ });
  await expect(weight).not.toBeChecked();
  await weight.check();
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download file" }).click();
  const download = await downloadReady;
  const path = await download.path();
  expect(JSON.parse(await readFile(path, "utf8")).filaments[0].weightRemaining).toBe(0);
});

test("health preview adds, edits, and removes staged fixes while keeping other choices", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "bulk-spoolio.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: ["Blue", "Red", "Green"].map((colorName) => ({
          id: colorName.toLowerCase(),
          colorName,
          brand: "Example",
          type: "PLA",
          weightTotal: 1000,
          weightRemaining: colorName === "Green" ? 1100 : undefined,
        })),
      }),
    ),
  });
  await expect(page.getByText("1 service · 3 spools")).toBeVisible();
  await page.getByRole("link", { name: "Health", exact: true }).click();
  await page.getByText("Fix multiple spools", { exact: true }).click();
  const weight = page.getByRole("spinbutton", { name: "Remaining weight for each spool (g)" });
  const issue = page.getByRole("combobox", { name: "Health issue" });
  const undo = page.getByRole("button", { name: "Undo staged change", exact: true });
  const redo = page.getByRole("button", { name: "Redo staged change", exact: true });
  await page.getByRole("button", { name: "Select all 2 available" }).click();
  await weight.fill("400");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await issue.selectOption("over-initial");
  await page.getByRole("button", { name: "Select all 1 available" }).click();
  await weight.fill("750");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await expect(page.getByText("2 fixes staged")).toBeVisible();
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.reload();
  const staged = page.getByRole("region", { name: "Staged fixes" });
  await expect(staged.getByText("2 fixes staged")).toBeVisible();
  await staged.getByRole("link", { name: "Preview fixes" }).click();
  await expect(page.getByRole("heading", { name: "Preview health fixes" })).toBeVisible();
  await expect(page.getByText("3 of 3 changes included")).toBeVisible();
  const green = page.getByRole("group", { name: /Example PLA Green/ });
  const red = page.getByRole("group", { name: /Example PLA Red/ });
  const add = page.getByRole("button", { name: "Add fix", exact: true });
  const downloadFile = page.getByRole("button", { name: "Download file" });
  await expect(add).toBeDisabled();
  await expect(green.getByRole("checkbox")).toHaveAccessibleName(/1100 → 750/);
  await undo.click();
  await expect(green).toHaveCount(0);
  await expect(page.getByText("2 of 2 changes included")).toBeVisible();
  await undo.click();
  await expect(page.getByRole("heading", { name: "No pending health fixes" })).toBeVisible();
  await expect(add).toBeEnabled();
  await expect(page.getByRole("button", { name: "Download file" })).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await expect(undo).toBeFocused();
  await redo.click();
  await redo.click();
  await expect(page.getByText("3 of 3 changes included")).toBeVisible();

  await undo.click();
  await red.getByRole("checkbox").uncheck();
  await expect(redo).toBeEnabled();
  await add.click();
  await expect(issue).toHaveValue("over-initial");
  await expect(issue).toBeFocused();
  await expect(downloadFile).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(add).toBeFocused();
  await expect(downloadFile).toBeEnabled();
  await add.click();
  const selectFixSpools = page.getByRole("button", { name: "Select all 1 available" });
  await selectFixSpools.click();
  const eligible = page.getByRole("list", { name: "Eligible spools" });
  await expect(eligible.getByRole("checkbox", { name: /Green/ })).toBeChecked();
  await selectFixSpools.press("Control+z");
  await expect(eligible.getByRole("checkbox", { name: /Green/ })).not.toBeChecked();
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await selectFixSpools.press("Control+Shift+z");
  await expect(eligible.getByRole("checkbox", { name: /Green/ })).toBeChecked();
  await weight.fill("750");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await expect(page).toHaveURL(/#\/apply\?from=health$/);
  await expect(add).toBeFocused();
  await expect(add).toBeDisabled();
  await expect(redo).toBeDisabled();
  await expect(page.getByText("2 fixes staged")).toBeVisible();
  await expect(green.getByRole("checkbox")).toBeChecked();
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByText("2 of 3 changes included")).toBeVisible();
  const blueChange = page.getByRole("group", { name: /Example PLA Blue/ }).getByRole("checkbox");
  const editWeight = page.getByRole("button", { name: /Edit fix .* for No remaining weight/ });
  await green.getByRole("checkbox").uncheck();
  await editWeight.click();
  await expect(weight).toHaveValue("400");
  await expect(weight).toBeFocused();
  await expect(downloadFile).toBeDisabled();
  await weight.fill("500");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Preview health fixes" })).toBeVisible();
  await expect(weight).toHaveValue("500");
  await expect(downloadFile).toBeDisabled();
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await page.getByRole("button", { name: "Cancel edit" }).click();
  await expect(blueChange).toHaveAccessibleName(/→ 400/);
  await editWeight.click();
  await weight.fill("450");
  await page.getByRole("button", { name: "Update staged fix" }).click();
  await expect(page).toHaveURL(/#\/apply\?from=health$/);
  await expect(blueChange).toHaveAccessibleName(/→ 450/);
  await expect(green.getByRole("checkbox")).not.toBeChecked();
  await green.getByRole("checkbox").check();
  await undo.click();
  await expect(blueChange).toHaveAccessibleName(/→ 400/);
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sync history" })).toBeVisible();
  await page.goBack();
  await expect(blueChange).toHaveAccessibleName(/→ 400/);
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await redo.click();
  await expect(blueChange).toHaveAccessibleName(/→ 450/);
  await expect(page.getByText("2 of 3 changes included")).toBeVisible();

  await page
    .getByRole("button", { name: /Remove fix .* for Remaining exceeds full weight/ })
    .click();
  await expect(page.getByText("1 fix staged")).toBeVisible();
  await expect(green).toHaveCount(0);
  await expect(red.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByText("1 of 2 changes included")).toBeVisible();
  await undo.click();
  await expect(green.getByRole("checkbox")).toHaveAccessibleName(/1100 → 750/);
  await expect(green.getByRole("checkbox")).toBeChecked();
  await redo.click();
  await expect(green).toHaveCount(0);

  const downloadReady = page.waitForEvent("download");
  await downloadFile.click();
  const download = await downloadReady;
  const result = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(
    result.filaments.map((spool: { weightRemaining?: number }) => spool.weightRemaining ?? null),
  ).toEqual([450, null, 1100]);

  await page.getByRole("button", { name: /Remove fix .* for No remaining weight/ }).click();
  await expect(page.getByRole("heading", { name: "No pending health fixes" })).toBeVisible();
  await add.click();
  await issue.selectOption("over-initial");
  await page.getByRole("button", { name: "Select all 1 available" }).click();
  await weight.fill("700");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await expect(green.getByRole("checkbox")).toHaveAccessibleName(/1100 → 700/);
  await expect(page.getByText("1 of 1 changes included")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Preview health fixes" })).toBeVisible();
  await expect(green.getByRole("checkbox")).toHaveAccessibleName(/1100 → 700/);
  await page.getByText("Batch history", { exact: true }).click();
  await expect(page.getByRole("list", { name: "Staged changes, newest first" })).toContainText(
    "Adding a fix",
  );
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByText(/Spoolio downloaded as a file/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose rollback file" })).toBeVisible();
});

test("health batches keep shelf assignments for separate groups of the same issue", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolman.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify(
        ["Blue", "Red", "Green", "Black"].map((name, index) => ({
          id: index + 1,
          location: null,
          initial_weight: 1000,
          remaining_weight: 500,
          filament: { id: index + 1, name, material: "PLA", vendor: { id: 1, name: "Example" } },
        })),
      ),
    ),
  });
  await page.getByRole("button", { name: "Spoolman 4 spools", exact: true }).click();
  await expect(page.getByText("1 service · 4 spools")).toBeVisible();
  await page.getByRole("link", { name: "Health", exact: true }).click();
  await page.getByText("Fix multiple spools", { exact: true }).click();
  await page.getByRole("combobox", { name: "Health issue" }).selectOption("missing-location");
  const location = page.getByRole("textbox", { name: "New location" });
  const blue = page.getByRole("checkbox", { name: /Blue/ });
  await blue.check();
  await page.getByRole("checkbox", { name: /Red/ }).check();
  await location.fill("Shelf A");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();

  await expect(blue).toBeDisabled();
  await expect(page.getByText("Already staged · Shelf A")).toHaveCount(2);
  await page.getByRole("button", { name: "Select all 2 available" }).click();
  await location.fill("Shelf B");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await expect(page.getByText("2 fixes staged")).toBeVisible();

  await page.getByRole("button", { name: /Edit fix .* Shelf A/ }).click();
  await expect(blue).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Green/ })).toBeDisabled();
  await location.fill("Shelf A2");
  await page.getByRole("button", { name: "Update staged fix" }).click();
  await page.getByRole("button", { name: "Preview batch" }).click();
  await expect(page.getByText("4 of 4 changes included")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Location: .* → Shelf A2/ })).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: /Location: .* → Shelf B/ })).toHaveCount(2);

  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download file" }).click();
  const result = JSON.parse(await readFile(await (await downloadReady).path(), "utf8")) as Array<{
    location: string;
  }>;
  expect(result.map((spool) => spool.location)).toEqual([
    "Shelf A2",
    "Shelf A2",
    "Shelf B",
    "Shelf B",
  ]);

  await page.getByRole("button", { name: "Back to health" }).click();
  await page.getByRole("button", { name: /Remove fix .* Shelf B/ }).click();
  await expect(page.getByText("1 fix staged")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Green/ })).toBeEnabled();
});

test("health undoes and redoes selection changes across all pages", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const matching = Array.from({ length: 22 }, (_, index) => ({
    id: `batch-${index}`,
    colorName: `Batch ${index}`,
    brand: "Polymaker",
    type: "PLA",
  }));
  const extras = [
    { id: "manual", colorName: "Batch Manual", brand: "Polymaker", type: "PETG" },
    { id: "brand", colorName: "Batch Other brand", brand: "Prusament", type: "PLA" },
    { id: "search", colorName: "Spot Check", brand: "Polymaker", type: "PLA" },
  ];
  await page.goto(`${APP_URL}#/load`);
  const picker = page.getByLabel("Choose inventory export files");
  await picker.setInputFiles({
    name: "filter-spoolio.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, filaments: [...matching, ...extras] })),
  });
  await expect(page.getByText("1 service · 25 spools")).toBeVisible();
  await picker.setInputFiles({
    name: "spoolman.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        {
          id: 41,
          filament: {
            id: 11,
            name: "Batch Other source",
            material: "PLA",
            vendor: { id: 1, name: "Polymaker" },
          },
        },
      ]),
    ),
  });
  await page.getByRole("button", { name: /^Spoolman 1 spool/ }).click();
  await expect(page.getByText("2 services · 26 spools")).toBeVisible();
  await page.getByRole("link", { name: "Health", exact: true }).click();
  await page.getByText("Fix multiple spools", { exact: true }).click();

  const search = page.getByRole("searchbox", { name: "Search spools" });
  const undo = page.getByRole("button", { name: "Undo selection", exact: true });
  const redo = page.getByRole("button", { name: "Redo selection", exact: true });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await search.fill("nothing matches");
  await expect(page.getByText("No eligible spools match these filters.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Select all matching (0)" })).toBeDisabled();
  await search.fill("batch manual");
  await page.getByRole("checkbox", { name: /Batch Manual/ }).check();

  await search.fill("BATCH");
  await page
    .getByRole("combobox", { name: "Brand", exact: true })
    .selectOption({ label: "Polymaker" });
  await page
    .getByRole("combobox", { name: "Material", exact: true })
    .selectOption({ label: "PLA" });
  await expect(page.getByRole("button", { name: "Select all matching (23)" })).toBeVisible();
  await page
    .getByRole("combobox", { name: "Source", exact: true })
    .selectOption({ label: "Spoolio" });
  await expect(page.getByRole("checkbox")).toHaveCount(20);
  const selectMatches = page.getByRole("button", { name: "Select all matching (22)" });
  await selectMatches.click();
  await selectMatches.press("Control+z");
  await expect(
    page.getByText(/1 selected.*22 available matches.*1 selected outside these filters/),
  ).toBeVisible();
  await selectMatches.press("Control+Shift+z");
  await expect(
    page.getByText(/23 selected.*22 available matches.*1 selected outside these filters/),
  ).toBeVisible();
  const selectedOnly = page.getByRole("button", { name: "Selected only", exact: true });
  await selectedOnly.click();
  await expect(selectedOnly).toHaveAttribute("aria-pressed", "true");
  const reviewed = page.getByRole("list", { name: "Selected spools" });
  await expect(reviewed.getByRole("checkbox")).toHaveCount(20);
  await page.getByRole("button", { name: "Show more spools" }).click();
  await expect(reviewed.getByRole("checkbox")).toHaveCount(23);
  const manual = reviewed.getByRole("checkbox", { name: /Batch Manual/ });
  await expect(manual).toBeChecked();
  await reviewed.getByRole("checkbox", { name: /Batch 21/ }).click();
  await expect(reviewed.getByRole("checkbox", { name: /Batch 21/ })).toHaveCount(0);
  await expect(manual).toBeFocused();

  await selectedOnly.click();
  await expect(search).toHaveValue("BATCH");
  await page.getByRole("button", { name: "Deselect matching (21)" }).click();
  await expect(page.getByText(/1 selected.*1 selected outside these filters/)).toBeVisible();
  await undo.click();
  await expect(page.getByText(/22 selected.*1 selected outside these filters/)).toBeVisible();
  await expect(search).toHaveValue("BATCH");
  await redo.click();
  await selectedOnly.click();
  await expect(reviewed.getByRole("checkbox")).toHaveCount(1);
  await expect(manual).toBeChecked();
  await undo.click();
  await expect(selectedOnly).toHaveAttribute("aria-pressed", "true");
  await expect(reviewed.getByRole("checkbox")).toHaveCount(20);

  await selectedOnly.click();
  await selectMatches.click();
  await expect(redo).toBeDisabled();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("23 of 26 available records selected")).toBeVisible();
  await selectedOnly.click();
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.getByText(/No spools selected/)).toBeVisible();
  await undo.click();
  await expect(page.getByText("23 selected · Showing 20 of 23")).toBeVisible();
  await page.getByRole("spinbutton", { name: /Remaining weight for each/ }).fill("350");
  await page.getByRole("button", { name: "Stage fix", exact: true }).click();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await page.getByRole("button", { name: "Preview batch" }).click();
  await expect(page.getByText("23 of 23 changes included")).toBeVisible();
  await expect(page.getByText("View changes for Spoolman")).toHaveCount(0);

  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download file" }).click();
  const result = JSON.parse(await readFile(await (await downloadReady).path(), "utf8")) as {
    filaments: Array<{ weightRemaining?: number }>;
  };
  expect(result.filaments.map((spool) => spool.weightRemaining ?? null)).toEqual([
    ...Array.from({ length: 23 }, () => 350),
    null,
    null,
  ]);
});

test("an empty apply route opens sources and one source can enter review", async ({ page }) => {
  await page.goto(`${APP_URL}#/apply`);
  await expect(page).toHaveURL(/#\/load$/);
  await expect(page.getByRole("heading", { name: "Load inventories" })).toBeVisible();

  await page.getByLabel("Choose inventory export files").setInputFiles(spoolio);
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();
  await page.getByRole("link", { name: "Sync", exact: true }).click();
  await expect(page).toHaveURL(/#\/review$/);
  await expect(page.getByRole("link", { name: "Add another source" })).toBeVisible();
});

test("the dedicated app loads two sources and requires approval before merging a suggested match", async ({
  page,
}) => {
  await page.goto(APP_URL);
  await expect(page.getByRole("heading", { name: "Inventory", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Add sources" }).click();
  await expect(page).toHaveTitle("Add sources · SpoolSync");

  await page.getByLabel("Choose inventory export files").setInputFiles([spoolio, spoolApp]);
  await expect(page.getByText("2 services · 2 spools")).toBeVisible();
  await page.getByRole("link", { name: "Back to inventory" }).click();
  await page.getByRole("link", { name: "Review differences", exact: true }).click();

  await expect(page).toHaveURL(/#\/review$/);
  await expect(page.getByRole("heading", { name: "Possible matches" })).toBeVisible();
  const groups = page
    .getByRole("navigation", { name: "Spool groups" })
    .locator(".review-list")
    .getByRole("button");
  await expect(groups).toHaveCount(2);

  await page.getByRole("button", { name: "Start match review" }).click();
  await page.getByRole("button", { name: "Same spool" }).click();
  await expect(groups).toHaveCount(1);
  await expect(page.getByText("0 possible matches to review")).toBeVisible();
  const undo = page.getByRole("button", { name: "Undo Sync change" });
  const redo = page.getByRole("button", { name: "Redo Sync change" });
  await undo.click();
  await expect(groups).toHaveCount(2);
  await page.reload();
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(groups).toHaveCount(1);
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByRole("button", { name: "Back to review" }).click();
  await undo.click();
  await expect(groups).toHaveCount(2);
  await page.getByRole("button", { name: "Keep separate" }).click();
  await expect(redo).toBeDisabled();
  await expect(page.getByRole("button", { name: "Confirm match" })).toHaveCount(0);
  await undo.press("Control+z");
  await expect(page.getByRole("button", { name: "Confirm match" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm match" }).click();
  await page.reload();
  const timelineToggle = page.getByRole("button", { name: "View Sync decision history" });
  const timeline = page.getByRole("region", { name: "Sync decision history" });
  await timelineToggle.click();
  const compareSteps = timeline.getByRole("button", { name: "Compare Sync steps" });
  await compareSteps.click();
  const comparison = timeline.getByRole("region", { name: "Compare Sync steps" });
  await expect(comparison).toContainText("Undecided");
  await expect(comparison).toContainText("Confirmed match");
  const matchSearch = comparison.getByRole("searchbox", { name: "Search comparison by spool" });
  await comparison.getByRole("button", { name: "Match decisions" }).click();
  await matchSearch.fill("Blue");
  await expect(comparison).toContainText("Confirmed match");
  await matchSearch.fill("missing spool");
  await expect(comparison).toContainText("No changes match this search or filter.");
  await matchSearch.press("Escape");
  await expect(comparison).toContainText("Confirmed match");
  await expect(timeline.getByRole("button", { name: "Return to this step" })).toHaveCount(0);
  await expect(groups).toHaveCount(1);
  await compareSteps.click();
  await timeline.getByRole("button", { name: /Start of retained history/ }).click();
  const preview = timeline.getByRole("region", { name: "Preview step 0" });
  await expect(preview).toContainText("Confirmed match");
  await expect(preview).toContainText("Undecided");
  await expect(groups).toHaveCount(1);
  await timeline.getByRole("button", { name: "Return to this step" }).click();
  await expect(groups).toHaveCount(2);
  await expect(timelineToggle).toBeFocused();
  await redo.click();
  await expect(groups).toHaveCount(1);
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
      headers: { "access-control-allow-origin": new URL(APP_URL).origin },
      body: JSON.stringify(body),
    });
  });

  await page.goto(`${APP_URL}#/load`);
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
  await page
    .getByRole("alertdialog", { name: "Forget this Spoolman connection?" })
    .getByRole("button", { name: "Forget connection" })
    .click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
});

test("Sync history restores only selected Spoolman fields after rechecking", async ({ page }) => {
  const vendor = { id: 7, name: "Example Filaments", empty_spool_weight: 193 };
  const filament = {
    id: 15,
    name: "Midnight PLA",
    material: "PLA",
    density: 1.24,
    diameter: 1.75,
    weight: 1000,
    color_hex: "1a1a1a",
    vendor,
  };
  const otherFilament = { ...filament, id: 16, name: "Bright PLA", color_hex: "fafafa" };
  const fake = createFakeSpoolman({
    info: { version: "0.23.0" },
    vendors: [vendor],
    filaments: [filament, otherFilament],
    spools: [
      {
        id: 41,
        registered: "2026-01-01T00:00:00Z",
        filament,
        initial_weight: 1000,
        remaining_weight: 640,
        used_weight: 360,
        location: "Shelf A",
        archived: false,
        extra: {},
      },
      {
        id: 42,
        registered: "2026-01-01T00:00:00Z",
        filament: otherFilament,
        initial_weight: 1000,
        remaining_weight: 800,
        used_weight: 200,
        location: "Shelf X",
        archived: false,
        extra: {},
      },
    ],
  });
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "*",
  };
  let failRestoreOnSecondSpool = false;
  let captureInterruptedRetry = false;
  let interruptedReport: string | null = null;
  await page.route("http://spoolman.test:7912/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (
      failRestoreOnSecondSpool &&
      request.method() === "PATCH" &&
      new URL(request.url()).pathname === "/api/v1/spool/42"
    ) {
      return route.fulfill({
        status: 503,
        json: { message: "Temporary spool write failure" },
        headers: cors,
      });
    }
    if (new URL(request.url()).pathname === "/api/v1/info")
      return route.fulfill({ json: { version: "0.23.0" }, headers: cors });
    if (
      captureInterruptedRetry &&
      request.method() === "PATCH" &&
      new URL(request.url()).pathname === "/api/v1/spool/42"
    ) {
      interruptedReport = await page.evaluate(
        (key) => localStorage.getItem(key),
        SYNC_ROLLBACK_RESULTS_KEY,
      );
    }
    const response = await fake.fetchImpl(request.url(), {
      method: request.method(),
      body: request.postData() ?? undefined,
    });
    return route.fulfill({
      status: response.status,
      body: await response.text(),
      headers: { ...cors, "content-type": "application/json" },
    });
  });

  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Spoolman server address").fill("http://spoolman.test:7912");
  await page.getByRole("button", { name: "Test and save connection" }).click();
  await expect(page.getByRole("heading", { name: "Connected to Spoolman 0.23.0" })).toBeVisible();
  await page.getByRole("button", { name: "Fetch spools" }).click();
  await expect(page.getByText("Loaded 2 spools from Spoolman.")).toBeVisible();
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: [
          {
            id: "spoolio-41",
            spoolmanId: 41,
            type: "PLA",
            brand: "Example Filaments",
            colorName: "Midnight PLA",
            colorHex: "#1a1a1a",
            diameter: 1.75,
            weightTotal: 1000,
            weightRemaining: 700,
            spoolWeight: 193,
          },
        ],
      }),
    ),
  });
  await expect(page.getByText("2 services · 3 spools")).toBeVisible();
  await page.getByRole("link", { name: /Review differences/ }).click();
  const syncDesktopViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  const groups = page.getByRole("navigation", { name: "Spool groups" });
  const groupFilter = page.getByRole("combobox", { name: "Filter spool groups" });
  await page.getByRole("button", { name: "Review unresolved fields" }).click();
  await expect(groupFilter).toHaveValue("open");
  await expect(groups.getByRole("heading", { name: "Spools" })).toBeFocused();
  await expect(groups.getByRole("button", { name: /Bright PLA/ })).toHaveCount(0);
  await groupFilter.selectOption("all");
  await groups.getByRole("button", { name: /Midnight PLA/ }).click();
  await expect(page.getByRole("heading", { name: /Midnight PLA/ })).toBeFocused();
  await expect(page.getByText("2 linked inventories")).toBeVisible();
  const fields = page.getByRole("region", { name: "Field comparison" });
  expect(await fields.evaluate((element) => element.scrollWidth)).toBe(
    await fields.evaluate((element) => element.clientWidth),
  );
  const resolution = page.getByLabel("Use for all");
  await expect(resolution).toBeVisible();
  const spoolioOption = await resolution
    .locator("option")
    .filter({ hasText: "Spoolio" })
    .getAttribute("value");
  expect(spoolioOption).not.toBeNull();
  await resolution.selectOption(spoolioOption!);
  const undoSync = page.getByRole("button", { name: "Undo Sync change" });
  const redoSync = page.getByRole("button", { name: "Redo Sync change" });
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByRole("button", { name: "Back to review" }).click();
  await groups.getByRole("button", { name: /Midnight PLA/ }).click();
  await undoSync.click();
  await expect(resolution).toHaveValue("-1");
  await page.reload();
  await groups.getByRole("button", { name: /Midnight PLA/ }).click();
  await redoSync.click();
  await expect(resolution).toHaveValue(spoolioOption!);
  await page.getByRole("textbox", { name: "Location", exact: true }).fill("Shelf B");
  await page.getByRole("button", { name: "Stage location" }).click();
  await page.getByRole("button", { name: "Back to spool groups" }).click();
  await expect(groups.getByRole("heading", { name: "Spools" })).toBeFocused();
  await groups.getByRole("button", { name: /Bright PLA/ }).click();
  await page.getByRole("textbox", { name: "Location", exact: true }).fill("Shelf Y");
  await page.getByRole("button", { name: "Stage location" }).click();
  const syncTimeline = page.getByRole("region", { name: "Sync decision history" });
  await page.getByRole("button", { name: "View Sync decision history" }).click();
  const compareSyncSteps = syncTimeline.getByRole("button", { name: "Compare Sync steps" });
  await compareSyncSteps.click();
  const syncComparison = syncTimeline.getByRole("region", { name: "Compare Sync steps" });
  const firstStep = syncComparison.getByRole("combobox", { name: "First step" });
  const secondStep = syncComparison.getByRole("combobox", { name: "Second step" });
  await firstStep.selectOption("0");
  await secondStep.selectOption("1");
  await expect(syncComparison).toContainText("No saved choice");
  await expect(syncComparison).toContainText("700");
  await expect(syncComparison).not.toContainText("Shelf B");
  await expect(syncComparison).not.toContainText("Shelf Y");
  await secondStep.selectOption("3");
  const comparisonSearch = syncComparison.getByRole("searchbox", {
    name: "Search comparison by spool",
  });
  await comparisonSearch.fill("midnight");
  await expect(syncComparison).toContainText("Shelf B");
  await expect(syncComparison).not.toContainText("Shelf Y");
  await syncComparison.getByRole("button", { name: "Field choices" }).click();
  await expect(syncComparison).toContainText("700");
  await expect(syncComparison).not.toContainText("Shelf B");
  await comparisonSearch.fill("#42");
  await expect(syncComparison).toContainText("No changes match this search or filter.");
  await syncComparison.getByRole("button", { name: "All changes" }).click();
  await expect(syncComparison).toContainText("Shelf Y");
  await expect(syncComparison).not.toContainText("Shelf B");
  await expect(firstStep).toHaveValue("0");
  await expect(secondStep).toHaveValue("3");
  await secondStep.selectOption("0");
  await expect(syncComparison).toContainText("Choose two different steps to compare.");
  await compareSyncSteps.click();
  await syncTimeline.getByRole("button", { name: /Start of retained history/ }).click();
  const earlier = syncTimeline.getByRole("region", { name: "Preview step 0" });
  await expect(earlier).toContainText("700");
  await expect(earlier).toContainText("No saved choice");
  await expect(earlier).toContainText("Shelf B");
  await expect(earlier).toContainText("Shelf Y");
  await earlier.getByRole("button", { name: "Return to this step" }).click();
  await groups.getByRole("button", { name: /Midnight PLA/ }).click();
  await expect(resolution).toHaveValue("-1");
  await page.getByRole("button", { name: "View Sync decision history" }).click();
  await syncTimeline.getByRole("button", { name: /Step 3$/ }).click();
  await syncTimeline.getByRole("button", { name: "Return to this step" }).click();
  await expect(resolution).toHaveValue(spoolioOption!);
  await page.getByRole("button", { name: /Preview plan/ }).click();

  await page.getByText("View changes for Spoolman", { exact: true }).click();
  const planSearch = page.getByRole("searchbox", { name: "Search Spoolman changes" });
  await planSearch.fill("bright");
  await expect(page.getByRole("group", { name: /Midnight PLA/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Deselect matching" }).click();
  const includedOnly = page.getByRole("button", { name: "Included only" });
  await includedOnly.click();
  await expect(page.getByRole("group", { name: /Bright PLA/ })).toHaveCount(0);
  await expect(page.getByRole("group", { name: /Midnight PLA/ })).toBeVisible();
  await includedOnly.click();
  await expect(planSearch).toHaveValue("bright");
  await page.getByRole("button", { name: "Select matching", exact: true }).click();
  await planSearch.clear();
  await expect(page.getByRole("group", { name: /Bright PLA/ })).toBeVisible();
  const applyHistory = page.getByRole("group", { name: "Apply selection history" });
  const undoApply = applyHistory.getByRole("button", { name: "Undo selection" });
  const redoApply = applyHistory.getByRole("button", { name: "Redo selection" });
  const midnightChanges = page.getByRole("group", { name: /Midnight PLA/ }).getByRole("checkbox");
  const brightChanges = page.getByRole("group", { name: /Bright PLA/ }).getByRole("checkbox");
  await planSearch.fill("midnight");
  const matchCount = await midnightChanges.count();
  expect(matchCount).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Deselect matching", exact: true }).click();
  await expect(midnightChanges.and(page.locator(":checked"))).toHaveCount(0);
  await undoApply.press("Control+z");
  await expect(midnightChanges.and(page.locator(":checked"))).toHaveCount(matchCount);
  await page.getByRole("button", { name: "Back to review" }).click();
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByText("View changes for Spoolman", { exact: true }).click();
  await redoApply.click();
  await expect(midnightChanges.and(page.locator(":checked"))).toHaveCount(0);
  await expect(brightChanges).toBeChecked();
  await page.reload();
  await page.getByText("View changes for Spoolman", { exact: true }).click();
  await expect(midnightChanges.and(page.locator(":checked"))).toHaveCount(0);
  await expect(brightChanges).toBeChecked();
  await undoApply.click();
  await expect(midnightChanges.and(page.locator(":checked"))).toHaveCount(matchCount);
  await page.setViewportSize(syncDesktopViewport);
  await expect(page.getByRole("button", { name: "Write to Spoolman" })).toBeVisible();
  await expect(page.getByLabel("Download a rollback file before writing")).toBeChecked();
  const rollbackDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Write to Spoolman" }).click();
  await expect(page.getByRole("dialog")).toContainText("2 updates will be sent to Spoolman");
  await page.getByRole("dialog").getByRole("button", { name: "Write changes" }).click();
  const rollback = await rollbackDownload;
  expect(rollback.suggestedFilename()).toMatch(/^spoolsync-rollback-spoolman-.*\.json$/);
  await expect(page.getByText("Updated spool #41")).toBeVisible();
  await expect(page.locator(".apply-status")).toBeEmpty();
  expect(fake.spools.get(41)?.remaining_weight).toBe(700);
  expect(fake.spools.get(41)?.location).toBe("Shelf B");
  await expect(page.getByRole("button", { name: "Write to Spoolman" })).toHaveCount(0);
  const inventoryLink = page.getByRole("link", { name: "Inventory", exact: true });
  await expect(inventoryLink).toHaveAccessibleDescription("3 loaded");
  await inventoryLink.click();
  // Rows start with their own service; other services' rows may mention Spoolman in "Linked to".
  const spoolmanRow = page
    .getByRole("row", { name: /^Spoolman / })
    .filter({ hasText: "Midnight PLA" });
  await expect(spoolmanRow).toContainText("700 g");

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.reload();
  const history = page.getByRole("region", { name: "Sync history" });
  await history.getByRole("button", { name: "Preview rollback", exact: true }).click();
  const preview = page.getByRole("region", { name: "Rollback preview" });
  await expect(preview.getByText(/700 → 640/)).toBeVisible();
  const locationField = preview.getByRole("checkbox", { name: /Location.*Shelf B.*Shelf A/ });
  const spoolFields = preview.getByRole("checkbox", { name: /Select all fields for .*#41/ });
  const otherSpool = preview.getByRole("checkbox", { name: /Select all fields for .*#42/ });
  await expect(locationField).toBeChecked();
  expect(fake.spools.get(41)?.remaining_weight).toBe(700);
  const confirm = preview.getByRole("button", { name: "Review and confirm restore" });
  const selectedOnly = preview.getByRole("button", { name: "Selected only", exact: true });
  const selectedChanges = preview.getByRole("list", { name: "Selected restore changes" });
  const undoSelection = preview.getByRole("button", { name: "Undo selection", exact: true });
  const redoSelection = preview.getByRole("button", { name: "Redo selection", exact: true });
  await expect(undoSelection).toBeDisabled();
  await expect(redoSelection).toBeDisabled();
  await otherSpool.uncheck();
  await spoolFields.uncheck();
  await expect(confirm).toBeDisabled();
  await expect(locationField).not.toBeChecked();
  await selectedOnly.click();
  await expect(
    preview.getByText("No changes selected. Turn off Selected only to choose changes."),
  ).toBeVisible();
  await selectedOnly.click();
  await spoolFields.check();
  const search = preview.getByRole("searchbox", { name: "Search spools" });
  const field = preview.getByRole("combobox", { name: "Field" });
  const otherLocation = preview.getByRole("checkbox", { name: /Location.*Shelf Y.*Shelf X/ });
  await field.selectOption("location");
  await expect(preview.getByRole("checkbox", { name: /700 → 640/ })).toHaveCount(0);
  const selectTwo = preview.getByRole("button", { name: "Select all matching (2)", exact: true });
  await selectTwo.click();
  await expect(otherLocation).toBeChecked();
  await selectTwo.press("Control+z");
  await expect(otherLocation).not.toBeChecked();
  await expect(locationField).toBeChecked();
  await expect(preview.getByText("2 of 3 fields selected across 1 spool.")).toBeVisible();
  await selectTwo.press("Control+Shift+z");
  await expect(otherLocation).toBeChecked();
  await preview.getByRole("button", { name: "Deselect matching (2)", exact: true }).click();
  await expect(preview.getByText("1 of 3 fields selected across 1 spool.")).toBeVisible();
  await undoSelection.click();
  await expect(locationField).toBeChecked();
  await expect(otherLocation).toBeChecked();
  await redoSelection.click();
  await expect(otherLocation).not.toBeChecked();
  await selectTwo.click();
  await expect(redoSelection).toBeDisabled();
  await search.fill("bRiGhT");
  await expect(locationField).toHaveCount(0);
  await expect(preview.getByText("1 matching change · 2 selected outside filters")).toBeVisible();
  await selectedOnly.click();
  await expect(selectedOnly).toHaveAttribute("aria-pressed", "true");
  await expect(selectedChanges.getByRole("checkbox", { name: /700 → 640/ })).toBeChecked();
  await expect(locationField).toBeChecked();
  await expect(otherLocation).toBeChecked();
  await otherLocation.click();
  await expect(otherLocation).toHaveCount(0);
  await expect(selectedChanges.locator("input:focus")).toHaveCount(1);
  await undoSelection.click();
  await expect(otherLocation).toBeChecked();
  await redoSelection.click();
  await expect(otherLocation).toHaveCount(0);
  await expect(preview.getByText("2 of 3 fields selected across 1 spool.")).toBeVisible();
  await selectedOnly.click();
  await expect(search).toHaveValue("bRiGhT");
  await expect(field).toHaveValue("location");
  await expect(locationField).toHaveCount(0);
  await preview.getByRole("button", { name: "Select all matching (1)", exact: true }).click();
  await preview.getByRole("button", { name: "Deselect matching (1)", exact: true }).click();
  await expect(otherLocation).not.toBeChecked();
  await search.fill("#41");
  await expect(locationField).toBeChecked();
  await preview.getByRole("button", { name: "Deselect matching (1)", exact: true }).click();
  await search.fill("no such spool");
  await expect(preview.getByText("No restore changes match these filters.")).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Select all matching (0)", exact: true }),
  ).toBeDisabled();
  await expect(confirm).toBeEnabled();
  await preview.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(locationField).not.toBeChecked();
  await expect(otherLocation).not.toBeChecked();
  await expect(spoolFields).toHaveJSProperty("indeterminate", true);
  await expect(preview.getByText("1 of 3 fields selected across 1 spool.")).toBeVisible();
  await selectedOnly.click();
  await expect(selectedChanges.getByRole("checkbox", { name: /700 → 640/ })).toBeChecked();
  await expect(locationField).toHaveCount(0);
  await confirm.click();
  const dialog = page.getByRole("dialog");
  const confirmationDetails = dialog.getByRole("region", { name: "Selected changes" });
  await expect(dialog).toContainText("1 field will be restored on 1 spool");
  await expect(confirmationDetails).toContainText("Midnight PLA · #41");
  await expect(confirmationDetails).toContainText("700 → 640");
  await expect(confirmationDetails).not.toContainText("Location");
  await expect(confirmationDetails).not.toContainText("Bright PLA");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(selectedChanges.getByRole("checkbox", { name: /700 → 640/ })).toBeChecked();
  expect(fake.spools.get(41)?.remaining_weight).toBe(700);

  await confirm.click();
  const row = fake.spools.get(41)!;
  row.remaining_weight = 699;
  row.used_weight = 301;
  await page.getByRole("dialog").getByRole("button", { name: "Restore values" }).click();
  await expect(preview.getByText(/Spoolman changed while you were reviewing/)).toBeVisible();
  await expect(preview.getByText(/was changed again/)).toBeVisible();
  await expect(confirm).toBeDisabled();
  expect(fake.spools.get(41)?.remaining_weight).toBe(699);

  row.remaining_weight = 700;
  row.used_weight = 300;
  await preview.getByRole("button", { name: "Close preview" }).click();
  await history.getByRole("button", { name: "Preview rollback", exact: true }).click();
  await expect(preview.getByText(/700 → 640/)).toBeVisible();
  await expect(locationField).not.toBeChecked();
  await expect(otherSpool).not.toBeChecked();
  await undoSelection.click();
  await expect(locationField).toBeChecked();
  await redoSelection.click();
  await expect(locationField).not.toBeChecked();
  const restoreBackup = page.waitForEvent("download");
  await confirm.click();
  row.location = "Shelf C";
  await page.getByRole("dialog").getByRole("button", { name: "Restore values" }).click();
  const restoreFile = JSON.parse(await readFile(await (await restoreBackup).path(), "utf8")) as {
    updates: Array<{ sourceId: string; changes: Array<{ field: string }> }>;
  };
  expect(
    restoreFile.updates.map(({ sourceId, changes }) => [
      sourceId,
      changes.map(({ field }) => field),
    ]),
  ).toEqual([["41", ["remainingWeight"]]]);
  await expect(preview.getByRole("region", { name: "Restored · 1" })).toContainText("700 → 640");
  expect(fake.spools.get(41)?.remaining_weight).toBe(640);
  expect(fake.spools.get(41)?.location).toBe("Shelf C");
  expect(fake.spools.get(42)?.location).toBe("Shelf Y");

  // Reopen the original write, then exercise mixed outcomes and a failure-only retry.
  const first = fake.spools.get(41)!;
  first.remaining_weight = 700;
  first.used_weight = 300;
  await preview.getByRole("button", { name: "Close preview" }).click();
  const originalWrite = history.getByRole("listitem").filter({ hasText: /2 updates, 0 new/ });
  await originalWrite.getByRole("button", { name: "Preview rollback", exact: true }).click();
  await expect(otherSpool).toBeVisible();
  await otherSpool.check();
  await confirm.click();
  failRestoreOnSecondSpool = true;
  const partialBackup = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Restore values" }).click();
  await partialBackup;
  await expect(preview.getByRole("region", { name: "Restored · 1" })).toContainText("700 → 640");
  await expect(preview.getByRole("region", { name: "Skipped · 1" })).toContainText("Location");
  await expect(preview.getByRole("region", { name: "Failed · 1" })).toContainText(
    "Bright PLA · #42",
  );
  const viewResults = originalWrite.getByRole("button", { name: "View rollback results" });
  await expect(viewResults).toBeVisible();
  await page.reload();
  const requestsBeforeOpening = fake.requests.length;
  await viewResults.click();
  const savedResults = page.getByRole("region", { name: "Rollback results", exact: true });
  await expect(savedResults.getByRole("region", { name: "Failed · 1" })).toContainText(
    "Bright PLA · #42",
  );
  await expect(savedResults.getByRole("region", { name: "Restored · 1" })).toContainText(
    "700 → 640",
  );
  await expect(savedResults.getByRole("region", { name: "Skipped · 1" })).toContainText("Location");
  expect(fake.requests.length).toBe(requestsBeforeOpening);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await viewResults.click();
  await expect(savedResults.getByRole("region", { name: "Failed · 1" })).toBeVisible();
  failRestoreOnSecondSpool = false;
  const requestsBeforeRetry = fake.requests.length;
  await savedResults.getByRole("button", { name: "Retry failed fields" }).click();
  const retryField = savedResults.getByRole("checkbox", {
    name: 'Location · "Shelf Y" → "Shelf X"',
  });
  const confirmRetry = savedResults.getByRole("button", { name: "Review and confirm retry" });
  await expect(retryField).toBeChecked();
  await retryField.uncheck();
  await expect(confirmRetry).toBeDisabled();
  await retryField.check();
  await confirmRetry.click();
  const retryDialog = page.getByRole("dialog");
  await expect(retryDialog).toContainText("1 field will be restored on 1 spool");
  await expect(retryDialog.getByRole("region", { name: "Selected changes" })).toContainText(
    "Bright PLA · #42",
  );
  await expect(retryDialog.getByRole("region", { name: "Selected changes" })).not.toContainText(
    "Midnight PLA",
  );
  const retryBackup = page.waitForEvent("download");
  captureInterruptedRetry = true;
  await retryDialog.getByRole("button", { name: "Restore values" }).click();
  await retryBackup;
  await expect(savedResults.getByRole("region", { name: "Restored · 1" })).toContainText(
    "Bright PLA · #42",
  );
  await expect(savedResults.getByRole("button", { name: "Retry failed fields" })).toHaveCount(0);
  expect(
    fake.requests
      .slice(requestsBeforeRetry)
      .filter(({ method }) => method === "PATCH")
      .map(({ path }) => path),
  ).toEqual(["/spool/42"]);
  expect(fake.spools.get(42)?.location).toBe("Shelf X");
  // Recreate a refresh before the retry returned, using the report captured at dispatch.
  expect(interruptedReport).toContain('"pending":true');
  await page.evaluate(([key, report]) => localStorage.setItem(key, report!), [
    SYNC_ROLLBACK_RESULTS_KEY,
    interruptedReport,
  ] as const);
  await page.reload();
  await viewResults.click();
  const attempts = savedResults.getByRole("combobox", { name: "Rollback attempt" });
  await expect(attempts.getByRole("option")).toHaveCount(3);
  await expect(attempts.getByRole("option").first()).toContainText("Attempt 3 · Retry");
  const exportDownload = page.waitForEvent("download");
  await savedResults.getByRole("button", { name: "Export rollback report" }).click();
  const exported = JSON.parse(await readFile(await (await exportDownload).path(), "utf8"));
  expect(exported.attempts).toHaveLength(3);
  expect(exported.attempts[2].outcomes).toEqual([
    expect.objectContaining({ sourceId: "42", field: "location", status: "restored" }),
  ]);
  await expect(savedResults.getByRole("region", { name: "Restored · 1" })).toContainText(
    "Bright PLA · #42",
  );
  await expect(savedResults.getByRole("region", { name: "Restored · 1" })).not.toContainText(
    "Midnight PLA",
  );
  await attempts.selectOption({ index: 1 });
  await expect(savedResults.getByRole("region", { name: "Failed · 1" })).toContainText(
    "Bright PLA · #42",
  );
  await expect(savedResults.getByRole("region", { name: "Restored · 1" })).toContainText(
    "700 → 640",
  );
  await expect(savedResults.getByRole("region", { name: "Skipped · 1" })).toContainText("Location");
  await expect(savedResults.getByRole("button", { name: "Retry failed fields" })).toHaveCount(0);
  await attempts.selectOption({ index: 2 });
  await expect(savedResults.getByRole("region", { name: "Skipped · 2" })).toContainText(
    "Bright PLA · #42",
  );
  await attempts.selectOption({ index: 0 });
  await expect(savedResults.getByRole("button", { name: "Retry failed fields" })).toHaveCount(0);
  const compare = savedResults.getByRole("button", { name: "Compare attempts", exact: true });
  await compare.click();
  const comparison = savedResults.getByRole("region", { name: "Compare rollback attempts" });
  const brightOutcome = comparison.getByRole("row").filter({ hasText: "Bright PLA · #42" });
  await expect(
    comparison.getByRole("heading", { name: "Compare rollback attempts" }),
  ).toBeFocused();
  await expect(comparison.getByText("1 restored after failure · 0 still failed")).toBeVisible();
  await expect(brightOutcome.getByRole("cell").nth(0)).toContainText("Failed");
  await expect(brightOutcome.getByRole("cell").nth(1)).toContainText("Restored");
  const midnightOutcome = comparison
    .getByRole("row")
    .filter({ hasText: /Midnight PLA.*700 → 640/ });
  await expect(midnightOutcome.getByRole("cell").nth(1)).toHaveText("Not included");
  const filter = comparison.getByRole("group", { name: "Filter field outcomes" });
  const fixed = filter.getByRole("button", { name: "Fixed by retry" });
  const stillFailed = filter.getByRole("button", { name: "Still failed" });
  await expect(fixed).toHaveAccessibleDescription("1 result");
  await expect(stillFailed).toHaveAccessibleDescription("0 results");
  await fixed.click();
  await expect(fixed).toHaveAttribute("aria-pressed", "true");
  await expect(brightOutcome).toBeVisible();
  await expect(midnightOutcome).toHaveCount(0);
  await stillFailed.click();
  await expect(stillFailed).toHaveAttribute("aria-pressed", "true");
  await expect(comparison.getByText("No fields failed in both attempts.")).toBeVisible();
  await expect(brightOutcome).toHaveCount(0);
  const needsReview = filter.getByRole("button", { name: "Needs review" });
  const desktopViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(needsReview).toHaveAccessibleDescription("0 results");
  await needsReview.click();
  await expect(needsReview).toHaveAttribute("aria-pressed", "true");
  await expect(brightOutcome).toHaveCount(0);
  await page.setViewportSize(desktopViewport);
  await fixed.click();
  await comparison.getByRole("combobox", { name: "Earlier attempt" }).selectOption({ index: 0 });
  await expect(comparison.getByText("0 restored after failure · 0 still failed")).toBeVisible();
  await expect(
    comparison.getByText("No earlier failures were restored in the later attempt."),
  ).toBeVisible();
  await filter.getByRole("button", { name: "All fields" }).click();
  await expect(brightOutcome.getByRole("cell").nth(0)).toContainText("Skipped");
  await compare.click();
  await expect(attempts.getByRole("option").first()).toContainText("Attempt 3 · Retry");
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await expect(spoolmanRow).toContainText("640 g");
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

  await page.goto(`${APP_URL}#/load`);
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

test("the Sync badge follows match decisions", async ({ page }) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories.")).toBeVisible();
  await page.getByRole("link", { name: "Review differences", exact: true }).click();
  const sync = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Sync", exact: true });
  await expect(sync).toHaveAccessibleDescription("3");
  await page.getByRole("button", { name: "All 3 are the same spool" }).click();
  await page.getByRole("button", { name: /Click again to confirm/ }).click();
  await expect(sync).toHaveAccessibleDescription("1");
});
