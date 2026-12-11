import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

test("the app fetches a Bambuddy inventory and forgets the connection", async ({ page }) => {
  await page.route("http://bambuddy.test:8000/**", async (route) => {
    const request = route.request();
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    expect(request.headers()["x-api-key"]).toBe("test-key");
    if (new URL(request.url()).pathname === "/api/v1/spoolman/inventory/spools")
      return route.fulfill({ status: 400, headers: cors });
    await route.fulfill({
      status: 200,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: 41,
            material: "PETG",
            brand: "Example Bambuddy Brand",
            color_name: "API yellow",
            rgba: "#EECC33",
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
  const fetchButton = panel.getByRole("button", { name: "Fetch spools" });
  await expect(fetchButton).toBeDisabled();
  await panel.getByLabel("Bambuddy server address").fill("http://bambuddy.test:8000/");
  await panel.getByLabel("API key", { exact: true }).fill("test-key");
  await fetchButton.click();
  await expect(panel.getByText("Loaded 1 spool.")).toBeVisible();
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();

  await panel.getByRole("button", { name: "Forget connection" }).click();
  await expect(panel.getByText("Connection forgotten.")).toBeVisible();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
});

test("a sample link loads the sample inventories once and they can be cleared", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/load?sample=1`);
  await expect(page.getByText("2 services ·")).toBeVisible();
  await expect(page).toHaveURL(/#\/load$/);
  await expect(page.getByText("You are looking at sample data.")).toBeVisible();
  await page.getByRole("button", { name: "Clear sample data" }).click();
  await expect(page.getByText("0 services · 0 spools")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try sample inventories" })).toBeVisible();
});

test("an empty target inventory can be started for a writable service", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Start an empty inventory").selectOption({ label: "Spoolio" });
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByText("Empty Spoolio inventory ready.")).toBeVisible();
  await expect(page.getByText("1 service · 0 spools")).toBeVisible();
  await expect(
    page.getByLabel("Start an empty inventory").locator("option", { hasText: "Spoolio" }),
  ).toHaveCount(0);
});

test("settings export downloads a settings file", async ({ page }) => {
  await page.goto(`${APP_URL}#/settings`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export settings" }).click();
  expect((await download).suggestedFilename()).toMatch(
    /^spoolsync-settings-\d{4}-\d{2}-\d{2}\.json$/,
  );
  await expect(page.getByText("Settings exported.")).toBeVisible();
});

test("the site sends its old app address to the app's own host", async ({ request }) => {
  const response = await request.get("/app/", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers()["location"]).toBe("https://app.spoolsync.com/");
});
