import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

test("Share draws cards, downloads a PNG under the site's CSP, and reopens from its link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByRole("link", { name: /8 spools/ })).toBeVisible();

  await page.goto(`${APP_URL}#/share`);
  const preview = page.locator(".preview img");
  await expect(preview).toHaveAttribute("alt", /Galaxy Black/);
  await page.getByRole("radio", { name: "Spool gauge" }).check();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  expect((await download).suggestedFilename()).toBe("spoolsync-spool-card.png");

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain("#/share?c=");

  const visitor = await context.newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "Shared card" })).toBeVisible();
  await expect(visitor.locator(".preview img")).toHaveAttribute("alt", /Galaxy Black/);

  // Receiving a link in a tab with a locally chosen style should still use the link's style.
  await page.goto(link.replace(/&s=spool$/, "&s=spec"));
  await expect(page.getByRole("heading", { name: "Shared card" })).toBeVisible();
  const receivedDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SVG" }).click();
  expect((await receivedDownload).suggestedFilename()).toBe("spoolsync-spec-card.svg");

  await page.goto(`${APP_URL}#/share`);

  await visitor.goto(`${APP_URL}#/share?c=broken`);
  await expect(visitor.getByText("This link could not be read")).toBeVisible();

  await page.getByRole("radio", { name: "Detailed stats" }).check();
  await expect(preview).toHaveAttribute("alt", /8 spools.*By material/);
});

test("a share link with an empty payload reports the incomplete link", async ({ page }) => {
  await page.goto(`${APP_URL}#/share?c=`);
  await expect(page.getByRole("heading", { name: "Shared card" })).toBeVisible();
  await expect(page.getByText("This link could not be read")).toBeVisible();
});

test("Share opens the requested spool beyond the picker limit", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles({
    name: "spoolio-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        filaments: Array.from({ length: 202 }, (_, index) => ({
          id: String(index + 1),
          brand: "Example",
          type: "PLA",
          colorName: `Example spool ${index + 1}`,
        })),
      }),
    ),
  });
  await expect(page.getByRole("link", { name: /202 spools/ })).toBeVisible();

  await page.goto(`${APP_URL}#/share?spool=spoolio%3A202`);
  const picker = page.getByRole("combobox", { name: "Spool", exact: true });
  const preview = page.locator(".preview img");
  await expect(picker).toHaveValue("spoolio:202");
  await expect(picker.getByRole("option")).toHaveCount(200);
  await expect(preview).toHaveAttribute("alt", /Example spool 202/);

  await picker.selectOption("spoolio:1");
  await expect(preview).toHaveAttribute("alt", /Example spool 1\b/);
  await page.goto(`${APP_URL}#/share?spool=spoolio%3A201`);
  await expect(picker).toHaveValue("spoolio:201");
  await expect(preview).toHaveAttribute("alt", /Example spool 201/);

  await page.goto(`${APP_URL}#/share?spool=spoolio%3A999`);
  await expect(page.getByText("The linked spool is not loaded.")).toBeVisible();
  await expect(preview).toHaveCount(0);
  await page.getByRole("link", { name: "Make your own card" }).click();
  await expect(preview).toHaveAttribute("alt", /Example spool 1\b/);
});
