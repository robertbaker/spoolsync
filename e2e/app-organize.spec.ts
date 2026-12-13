import { expect, test } from "@playwright/test";

import { createFakeSpoolman } from "../packages/spoolsync-core/src/adapters/spoolman/fake-server";
import { APP_URL } from "./app-url";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};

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
