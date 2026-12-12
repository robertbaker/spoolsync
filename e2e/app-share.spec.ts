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

  await visitor.goto(`${APP_URL}#/share?c=broken`);
  await expect(visitor.getByText("This link could not be read")).toBeVisible();

  await page.getByRole("radio", { name: "Detailed stats" }).check();
  await expect(preview).toHaveAttribute("alt", /8 spools.*By material/);
});
