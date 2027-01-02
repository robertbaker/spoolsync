import { expect, test } from "@playwright/test";
import { createFakeSpoolman } from "@spoolsync/core/adapters/spoolman/fake-server";

import { APP_URL } from "./app-url";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};

test("Organize keeps the newest chosen plan when an older file is still reading", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("Loaded two sample inventories.")).toBeVisible();
  await page.goto(`${APP_URL}#/organize`);
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const text = await read.call(this);
      if (this.name === "older.csv") {
        document.documentElement.dataset.pendingOrganizeRead = this.name;
        await new Promise<void>((resolve) =>
          window.addEventListener("release-older-plan", () => resolve(), { once: true }),
        );
      }
      return text;
    };
  });
  const input = page.getByLabel("Storage plan (CSV)");
  await input.setInputFiles({
    name: "older.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("ID,Location\n1,Older shelf\n"),
  });
  await expect(page.locator("html")).toHaveAttribute("data-pending-organize-read", "older.csv");
  await input.setInputFiles({
    name: "newest.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("ID,Location\n1,New shelf\n2,New bin\n"),
  });
  await expect(page.getByText("Loaded locations for 2 spools.")).toBeVisible();
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("release-older-plan"));
    await Promise.resolve();
    await Promise.resolve();
  });
  await page.reload();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("spoolsync:organize") ?? "{}").plan),
  ).toEqual({ "1": "New shelf", "2": "New bin" });
});

test("Organize remembers answers and writes in-place locations after a rollback file", async ({
  page,
}) => {
  const filament = { id: 15, name: "Midnight", material: "PLA", density: 1.24, diameter: 1.75 };
  const spool = (id: number, location: string) => ({
    id,
    registered: "2026-01-01T00:00:00Z",
    filament,
    used_weight: 0,
    remaining_weight: 1000,
    location,
    archived: false,
    extra: {},
  });
  const fake = createFakeSpoolman({
    info: { version: "0.23.0" },
    filaments: [filament],
    spools: [spool(1, "Box"), spool(2, "Box")],
  });
  const patches: string[] = [];
  await page.route("http://spoolman.test:7912/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() === "PATCH") patches.push(request.postData() ?? "");
    if (new URL(request.url()).pathname === "/api/v1/info")
      return route.fulfill({ json: { version: "0.23.0" }, headers: cors });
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

  await page.goto(`${APP_URL}#/organize`);
  await page.getByLabel("Storage plan (CSV)").setInputFiles({
    name: "plan.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,location\n1,Shelf A\n2,Shelf B\n"),
  });
  await expect(page.getByText("1 of 2 to check")).toBeVisible();
  await expect(page.getByText("Pick up from Box")).toBeVisible();
  await page.getByRole("button", { name: "In place →" }).click();
  await page.getByRole("button", { name: "← Not available" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Not available (1)" })).toBeVisible();
  expect(patches).toEqual([]);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Write 1 location" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /write/i }).click();
  expect((await download).suggestedFilename()).toContain("rollback");
  await expect.poll(() => patches).toEqual([JSON.stringify({ location: "Shelf A" })]);
  await expect(page.getByRole("button", { name: "Write 1 location" })).toHaveCount(0);
});

test("Organize switches views and rearranges spools on the shelf map", async ({ page }) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByRole("link", { name: /2 sources/ })).toBeVisible();
  await page.goto(`${APP_URL}#/organize`);
  const guide = page.getByRole("button", { name: "Don’t show again" });
  if (await guide.isVisible()) await guide.click();

  await page.getByRole("button", { name: "Shelves", exact: true }).click();
  await page.getByRole("button", { name: "Arrange spools" }).click();
  await expect(page.getByText("Arranged every spool.")).toBeVisible();
  await page.getByLabel("Start from a template").selectOption("blank");
  await page.getByRole("button", { name: "Use template" }).click();
  await expect(page.locator(".shelf h3")).toHaveText(["No location (8)"]);
  await page.getByText("Your own storage types").click();
  await page.getByLabel("Type name").fill("Narrow shelf");
  await page.getByLabel("Default spools per row").fill("3");
  await page.getByRole("button", { name: "Save type" }).click();
  await page.getByLabel("Storage name").fill("Aisle");
  await page.getByRole("combobox", { name: /^Storage type/ }).selectOption("Narrow shelf");
  await page.getByRole("button", { name: "Add or resize" }).click();

  const first = page.getByRole("group", { name: "Aisle - Tier 1, Slot 1" });
  const second = page.getByRole("group", { name: "Aisle - Tier 1, Slot 2" });
  const spool = page.locator(".spool").first();
  const name = await spool.getAttribute("aria-label");
  await spool.dragTo(first);
  await expect(first.getByRole("button", { name: name! })).toBeVisible();

  // Tapping works without dragging, and survives a reload.
  await first.getByRole("button", { name: name! }).click();
  await page.getByRole("button", { name: "Move here: Aisle - Tier 1, Slot 2" }).click();
  await page.reload();
  await expect(second.getByRole("button", { name: name! })).toBeVisible();

  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page.getByText("Aisle - Tier 1, Slot 2")).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("searchbox", { name: "Find a spool" }).fill("slot 2");
  await page.getByRole("button", { name: /^In place: / }).click();
  await expect(page.getByRole("button", { name: /again$/ })).toBeVisible();
  const progress = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download progress" }).click();
  const file = await progress;
  expect(file.suggestedFilename()).toBe("spoolsync-organize.json");
  expect(await file.failure()).toBeNull();
});

test("Organize supports status filters, batch confirmation, swapping, and CSV plan export", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByRole("link", { name: /2 sources/ })).toBeVisible();
  await page.goto(`${APP_URL}#/organize`);
  const guide = page.getByRole("button", { name: "Don’t show again" });
  if (await guide.isVisible()) await guide.click();

  // Open the collapsible organizer guide.
  await page.getByRole("button", { name: "How the organizer works" }).click();
  await expect(page.getByText(/1\. Map your room in Shelves/)).toBeVisible();

  // Switch to Shelves, test preset & custom grouping/sort, arrange spools, and swap two spools.
  await page.getByRole("button", { name: "Shelves", exact: true }).click();
  await page.getByLabel("Order").selectOption("color-material");
  await page.getByRole("button", { name: "Custom grouping & sort" }).click();
  await page.getByLabel("Group rows by").selectOption("base-material");
  await expect(page.getByLabel("Order")).toHaveValue("custom");
  await page.getByLabel("Order").selectOption("material-color");
  await page.getByRole("button", { name: "Arrange spools" }).click();
  await expect(page.getByText("Arranged every spool.")).toBeVisible();

  // Verify the mini visual slot locator appears on the flashcard.
  await page.getByRole("button", { name: "One at a time", exact: true }).click();
  await expect(page.locator(".mini-shelf")).toBeVisible();
  await expect(page.locator(".mini-slot[data-target='true']")).toBeVisible();
  await page.getByRole("button", { name: "Shelves", exact: true }).click();

  const spools = page.locator(".spool");
  const firstLabel = await spools.nth(0).getAttribute("aria-label");
  await spools.nth(0).click();
  await page
    .getByRole("button", { name: /^Swap with / })
    .first()
    .click();
  await expect(page.getByRole("status").first()).toContainText("Swapped");

  // Confirm all spools in the first shelf at once, then filter by Moves and In place in List view.
  await page
    .getByRole("button", { name: /^Mark shelf in place/ })
    .first()
    .click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: /^Moves \(/ }).click();
  await expect(page.locator(".where").first()).toContainText("→");
  await page.getByRole("button", { name: /^In place \(/ }).click();
  await expect(page.getByRole("button", { name: /again$/ }).first()).toBeVisible();

  // Empty a shelf from Shelves view and undo it, then rename a shelf.
  await page.getByRole("button", { name: "Shelves", exact: true }).click();
  await page.getByRole("button", { name: "Empty shelf" }).first().click();
  await expect(page.getByRole("status").first()).toContainText("Emptied");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Rename" }).first().click();
  await page.locator(".rename-form input").fill("Main Rack");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").first()).toContainText("Renamed to Main Rack.");
  await page.getByRole("button", { name: "Duplicate" }).first().click();
  await expect(page.getByRole("status").first()).toContainText("Duplicated");
  await page
    .getByRole("button", { name: /^Move .* later$/ })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Print spool stickers" })).toBeVisible();
  await expect(page.getByLabel("Keep spools marked in place")).toBeChecked();

  // Reset answers and clear planned moves.
  await page.getByRole("button", { name: "Reset answers" }).click();
  await expect(page.getByText("Cleared all check-off answers.")).toBeVisible();
  await page.getByRole("button", { name: "Clear planned moves" }).click();
  await expect(page.getByText("Cleared planned moves.")).toBeVisible();

  // Test inline location change on the flashcard.
  await page.getByRole("button", { name: "One at a time", exact: true }).click();
  await page.getByRole("button", { name: "Change location" }).click();
  await page.getByLabel("Change location").fill("Custom Shelf - Tier 1, Slot 1");
  await page.getByRole("button", { name: "Set location" }).click();
  await expect(page.getByRole("status").first()).toContainText("Custom Shelf - Tier 1, Slot 1");

  // Download storage plan CSV.
  const planDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download storage plan (CSV)" }).click();
  const planFile = await planDownload;
  expect(planFile.suggestedFilename()).toBe("spoolsync-storage-plan.csv");
  expect(await planFile.failure()).toBeNull();
  expect(firstLabel).toBeTruthy();
});
