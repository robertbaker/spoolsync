import { expect, test } from "@playwright/test";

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

test("the app serves its Inter font", async ({ page }) => {
  await page.goto(APP_URL);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const faces = await page.evaluate(async () =>
    (await document.fonts.load("16px Inter")).map((face) => face.status),
  );
  expect(faces).toEqual(["loaded"]);
});

test("a failed screen download offers a way to recover", async ({ page }) => {
  const screenChunk = "**/InsightsScreen-*.js";
  await page.route(screenChunk, (route) => route.abort());
  await page.goto(`${APP_URL}#/insights`);
  await expect(
    page.getByRole("heading", { name: "This screen could not be loaded" }),
  ).toBeVisible();
  await page.unroute(screenChunk);
  await page.getByRole("button", { name: "Reload the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
});

test("the command palette navigates to screens and finds a loaded spool", async ({ page }) => {
  await page.goto(`${APP_URL}#/load`);
  await page.getByLabel("Choose inventory export files").setInputFiles(spoolio);
  await expect(page.getByText("1 service · 1 spool")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("combobox", { name: "Command palette" });
  await expect(palette).toBeFocused();
  await palette.fill("health");
  await expect(
    page.getByRole("listbox", { name: "Results" }).getByRole("option").first(),
  ).toContainText("Go to Health");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/tools$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inventory health" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await palette.fill("example blue");
  await page.getByRole("option", { name: /Example/ }).click();
  await expect(page).toHaveURL(/#\/review\?spool=spoolio%3Aspoolio-1$/);

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
});

test("keyboard shortcuts open help and jump between screens", async ({ page }) => {
  await page.goto(APP_URL);
  await page.locator("body").click();
  await page.keyboard.press("Shift+?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toBeVisible();
  await expect(help.getByText("G then S")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();

  await page.keyboard.press("g");
  await page.keyboard.press("s");
  await expect(page).toHaveURL(/#\/review$/);
  await page.keyboard.press("g");
  await page.keyboard.press(",");
  await expect(page).toHaveURL(/#\/settings$/);
});

test("the shell’s What’s new shortcut opens release notes and focuses their heading", async ({
  page,
}) => {
  await page.route("https://raw.githubusercontent.com/**", (route) =>
    route.fulfill({
      body: "## 1.0.0 (2026-12-01)\n### Features\n* Example release",
      contentType: "text/plain",
    }),
  );
  await page.goto(APP_URL);
  await page.getByText("Help", { exact: true }).click();
  await page.getByRole("button", { name: "What’s new", exact: true }).click();

  const changelog = page.getByRole("region", { name: "What’s new", exact: true });
  await expect(changelog.getByRole("heading", { name: "What’s new" })).toBeFocused();
  await expect(changelog.getByRole("button", { name: "Hide release notes" })).toBeVisible();
  await expect(changelog.getByRole("searchbox", { name: "Search release notes" })).toBeVisible();
});

test("the guided tour walks the screens and ends with Escape", async ({ page }) => {
  await page.goto(APP_URL);
  await page.getByText("Help", { exact: true }).click();
  await page.getByRole("button", { name: "Take a tour" }).click();
  const tour = page.getByRole("dialog", { name: "Welcome to SpoolSync" });
  await expect(tour).toBeVisible();
  await expect(page.locator('.rail [data-tour="nav-inventory"]')).toHaveClass(
    /shell-tour-highlight/,
  );
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/#\/load$/);
  await expect(page.getByRole("dialog", { name: "Add your sources" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Add your sources" })).toBeHidden();
  await expect(page.locator(".shell-tour-highlight")).toHaveCount(0);
});

test("the setup guide explains exports and opens Add sources", async ({ page }) => {
  await page.goto(APP_URL);
  await page.getByText("Help", { exact: true }).click();
  await page.getByRole("button", { name: "Setup guide" }).click();
  const guide = page.getByRole("dialog", { name: "Which apps do you use?" });
  await expect(guide).toBeVisible();
  await guide.getByRole("checkbox", { name: /Spoolman/ }).check();
  await guide.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Export from Spoolman" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "See connection options" }).click();
  await expect(page).toHaveURL(/#\/load$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the phone bar fits at 360px with the rest under More", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(APP_URL);
  const bar = page.locator("nav.mobile-bottom-nav");
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  for (const name of ["Inventory", "Sync", "Health", "Settings"])
    await expect(bar.getByRole("link", { name, exact: true })).toBeVisible();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(360);

  await bar.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("navigation", { name: "More screens" });
  await expect(more).toBeVisible();
  await more.getByRole("link", { name: "Workshop" }).click();
  await expect(page).toHaveURL(/#\/workshop$/);
  await expect(more).toBeHidden();
  await expect(bar.getByRole("button", { name: /More/ })).toHaveClass(/active/);

  // The footer links live in the phone More menu; the desktop rail no longer carries them.
  await bar.getByRole("button", { name: /More/ }).click();
  await expect(page.getByRole("link", { name: /SpoolSync website/ })).toHaveAttribute(
    "href",
    "https://www.spoolsync.com/",
  );
});

test("the manifest and worker are served, and loopback never registers a worker", async ({
  page,
  request,
}) => {
  const manifest = await request.get(new URL("manifest.webmanifest", APP_URL).href);
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({ name: "SpoolSync", display: "standalone" });
  const worker = await request.get(new URL("sw.js", APP_URL).href);
  expect(worker.ok()).toBe(true);
  expect(worker.headers()["cache-control"]).toContain("no-cache");
  expect(await worker.text()).not.toContain("__VERSION__");

  await page.goto(APP_URL);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "./manifest.webmanifest",
  );
  const registrations = await page.evaluate(
    async () => (await navigator.serviceWorker.getRegistrations()).length,
  );
  expect(registrations).toBe(0);
});
