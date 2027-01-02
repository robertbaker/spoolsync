import { expect, test, type Page } from "@playwright/test";
import { makeSpool } from "@spoolsync/core/core/testing";

import { APP_URL } from "./app-url";

async function loadSamples(page: Page): Promise<void> {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("2 services ·")).toBeVisible();
  await page.goto(`${APP_URL}#/workshop`);
  await expect(page.getByRole("heading", { name: "Workshop", level: 1 })).toBeVisible();
}

test("the Workshop points to loading sources when nothing is loaded", async ({ page }) => {
  await page.goto(`${APP_URL}#/workshop`);
  await expect(page.getByText("No spools loaded")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add sources" }).last()).toHaveAttribute(
    "href",
    "#/load",
  );
});

test("Workshop opens a real spool with spaces and a sample-like prefix in its ID", async ({
  page,
}) => {
  const id = "sample-production rack 7";
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: [{ id, brand: "Example", type: "PLA", colorName: "Workshop Blue" }],
      }),
    ),
  });
  await expect(page.getByRole("link", { name: /1 spool\b/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear sample data" })).toHaveCount(0);

  await page.goto(`${APP_URL}#/workshop`);
  await page.getByLabel("Label code or barcode").fill(`spoolio:${id}`);
  await page.getByRole("button", { name: "Find spool" }).click();
  await expect(page.getByRole("link", { name: "Open in Sync" })).toHaveAttribute(
    "href",
    `#/review?spool=${encodeURIComponent(`spoolio:${id}`)}`,
  );
});

test("a typed label code finds a spool that opens in Sync and can be weighed in", async ({
  page,
}) => {
  await loadSamples(page);

  await page.getByLabel("Label code or barcode").fill("spoolio:nope");
  await page.getByRole("button", { name: "Find spool" }).click();
  await expect(page.getByText("No loaded spool has the code spoolio:nope.")).toBeVisible();

  await page.getByLabel("Label code or barcode").fill("spoolio:sample-spoolio-2");
  await page.getByRole("button", { name: "Find spool" }).click();
  await expect(page.locator('[data-spool="spoolio:sample-spoolio-2"]').first()).toContainText(
    "Prusament PETG Orange",
  );
  await expect(page.getByRole("link", { name: "Open in Sync" })).toHaveAttribute(
    "href",
    "#/review?spool=spoolio%3Asample-spoolio-2",
  );

  await page.getByLabel("Empty spool").fill("200");
  await page.getByLabel("Scale reading").fill("0x400");
  await expect(page.getByRole("button", { name: "Stage as edit for Sync" })).toBeDisabled();
  await page.getByLabel("Scale reading").fill("1000");
  await expect(page.locator("#weigh-in-result")).toContainText("800 g of filament left");
  await page.getByRole("button", { name: "Stage as edit for Sync" }).click();
  await expect(page.getByText("Staged 800 g as the remaining weight.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Review it in Sync" })).toHaveAttribute(
    "href",
    "#/review?spool=spoolio%3Asample-spoolio-2",
  );
});

test("searching chooses a spool, and the drying guide remembers a drying day", async ({ page }) => {
  await loadSamples(page);

  await page.getByLabel("Search loaded spools").fill("Orange");
  await page.getByRole("list", { name: "Matching spools" }).getByRole("button").first().click();
  await expect(page.getByRole("link", { name: "Open in Sync" })).toBeVisible();

  const petg = page.getByRole("region", { name: "PETG", exact: true });
  await expect(petg).toContainText("No drying recorded");
  await petg
    .getByRole("button", { name: /^Mark .* as dried today$/ })
    .first()
    .click();
  await expect(petg.getByText(/left · Dried today/).first()).toBeVisible();
  await expect(petg.getByRole("button", { name: /^Forget drying date for / })).toHaveCount(1);

  await page.reload();
  await expect(
    page.getByRole("region", { name: "PETG", exact: true }).getByText(/left · Dried today/),
  ).toHaveCount(1);
});

test("every spool in a large drying group can be marked as dried", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: ["PETG", "TPU"].flatMap((type) =>
          Array.from({ length: 31 }, (_, index) => ({
            id: `${type}-${index}`,
            brand: "Example",
            type,
            colorName: `Color ${String(index).padStart(2, "0")}`,
            weightRemaining: 500,
          })),
        ),
      }),
    ),
  });
  await expect(page.getByRole("link", { name: /62 spools\b/ })).toBeVisible();
  await page.goto(`${APP_URL}#/workshop`);

  const petg = page.getByRole("region", { name: "PETG", exact: true });
  const tpu = page.getByRole("region", { name: "TPU", exact: true });
  const last = petg.locator('[data-spool="spoolio:PETG-30"]');
  await expect(last).toHaveCount(0);
  await petg.getByRole("button", { name: "Show all 31" }).click();
  await last.getByRole("button", { name: /^Mark .* as dried today$/ }).click();
  await expect(last).toContainText("left · Dried today");
  await expect(tpu.locator('[data-spool="spoolio:TPU-30"]')).toHaveCount(0);
  await petg.getByRole("button", { name: "Show fewer" }).click();
  await expect(last).toHaveCount(0);
});

test("Workshop drying records follow the original server when spool IDs are reused", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/workshop`);
  const changeInventory = async (connectionId: string, name: string) => {
    const inventory = {
      source: "spoolman",
      origin: "api",
      connectionId,
      loadedAt: new Date().toISOString(),
      warnings: [],
      spools: [makeSpool("spoolman", "1", { name, material: "PETG", remainingWeight: 500 })],
    };
    await page.evaluate((value) => {
      sessionStorage.setItem("spoolsync:load:spoolman", JSON.stringify(value));
    }, inventory);
    await page.reload();
  };
  const entry = page.locator('li[data-spool="spoolman:1"]');
  await changeInventory("https://first.example", "First server spool");
  await entry.getByRole("button", { name: /^Mark .* as dried today$/ }).click();
  await expect(entry).toContainText("Dried today");
  await changeInventory("https://second.example", "Second server spool");
  await expect(entry).toContainText("Second server spool");
  await expect(entry).toContainText("No drying recorded");
  await changeInventory("https://first.example", "First server spool");
  await expect(entry).toContainText("Dried today");
});

test("labels print as a sheet on their own", async ({ page }) => {
  await loadSamples(page);
  await page.evaluate(() => {
    window.print = () => {
      const sheet = document.querySelector("body > .workshop-label-sheet");
      document.body.dataset.printedLabels = sheet?.getAttribute("data-labels") ?? "none";
      dispatchEvent(new Event("afterprint"));
    };
  });

  const labels = page.getByRole("region", { name: "Print labels", exact: true });
  await page
    .getByRole("navigation", { name: "Jump to" })
    .getByRole("button", { name: "Print labels" })
    .click();
  await expect(labels.getByRole("heading", { name: "Print labels" })).toBeFocused();
  await expect(labels.getByRole("article", { name: /^Label for / }).first()).toBeVisible();
  await labels.getByLabel("Label size").selectOption("small");
  await labels.getByRole("button", { name: "Print labels" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-labels", /^[1-9]\d*$/);
  await expect(page.locator(".workshop-label-sheet")).toHaveCount(0);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "Workshop", level: 1 })).toBeVisible();
  await page.emulateMedia({ media: "screen" });
});

test("the camera scanner opens and closes, and the Workshop fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadSamples(page);

  await page.getByRole("button", { name: "Scan with camera" }).click();
  const dialog = page.getByRole("dialog", { name: "Scan a spool" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close scanner" }).click();
  await expect(dialog).toBeHidden();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
