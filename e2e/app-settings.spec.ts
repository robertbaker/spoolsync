import { expect, test, type Page } from "@playwright/test";

import { APP_URL } from "./app-url";

const SETTINGS_URL = `${APP_URL}#/settings`;

async function openSettings(page: Page): Promise<void> {
  await page.goto(SETTINGS_URL);
  await expect(page.locator("#settings-title")).toBeVisible();
}

const storageValue = (page: Page, key: string) =>
  page.evaluate((name) => localStorage.getItem(name), key);

test("theme and accent color apply at once and survive a reload", async ({ page }) => {
  await openSettings(page);
  const html = page.locator("html");
  const appearance = page.getByRole("region", { name: "Appearance" });

  await appearance.getByRole("radio", { name: "Dark" }).check();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await appearance.getByRole("radio", { name: "Ocean" }).check();
  await expect(html).toHaveAttribute("data-palette", "ocean");
  expect(await storageValue(page, "color-theme")).toBe("dark");
  expect(await storageValue(page, "spoolsync:palette")).toBe("ocean");

  // Applied before the app mounts by theme-init, imported first in main.ts.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-palette", "ocean");
  await expect(appearance.getByRole("radio", { name: "Dark" })).toBeChecked();

  await appearance.getByRole("radio", { name: "Match system" }).check();
  await appearance.getByRole("radio", { name: "Filament" }).check();
  await expect(html).not.toHaveAttribute("data-theme");
  await expect(html).not.toHaveAttribute("data-palette");
  expect(await storageValue(page, "color-theme")).toBeNull();
  expect(await storageValue(page, "spoolsync:palette")).toBeNull();
});

test("weight unit, auto-fetch, and low-stock preferences are saved", async ({ page }) => {
  await openSettings(page);
  const preferences = page.getByRole("region", { name: "Preferences" });

  await preferences.getByRole("radio", { name: "Ounces (oz)" }).check();
  await preferences
    .getByRole("checkbox", { name: "Fetch connected services when Load opens" })
    .check();
  await preferences.getByLabel("Low-stock threshold").selectOption("30");

  expect(JSON.parse((await storageValue(page, "spoolsync:display")) ?? "{}")).toMatchObject({
    weightUnit: "oz",
  });
  expect(JSON.parse((await storageValue(page, "spoolsync:prefs")) ?? "{}")).toMatchObject({
    autoFetch: true,
  });
  expect(await storageValue(page, "spoolsync:low-stock-percent")).toBe("30");

  await page.reload();
  await expect(preferences.getByRole("radio", { name: "Ounces (oz)" })).toBeChecked();
  await expect(
    preferences.getByRole("checkbox", {
      name: "Fetch connected services when Load opens",
    }),
  ).toBeChecked();
  await expect(preferences.getByLabel("Low-stock threshold")).toHaveValue("30");
});

test("the language changes the app at once and survives a reload", async ({ page }) => {
  await openSettings(page);
  const html = page.locator("html");
  const nav = page.locator(".rail-nav");
  await expect(html).toHaveAttribute("lang", "en");

  await page.getByLabel("Language").selectOption("de");
  await expect(html).toHaveAttribute("lang", "de");
  await expect(nav.getByRole("link", { name: "Einstellungen" })).toBeVisible();
  await expect(page.getByLabel("Sprache")).toHaveValue("de");
  await expect(page.locator("#settings-title")).toHaveText("Einstellungen");
  expect(await storageValue(page, "spoolsync:language")).toBe("de");

  await page.reload();
  await expect(html).toHaveAttribute("lang", "de");
  await expect(nav.getByRole("link", { name: "Inventar" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Befehlspalette" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByLabel("Sprache").selectOption("en");
  await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
  expect(await storageValue(page, "spoolsync:language")).toBeNull();
});

test("saved data lists groups and forgets one group or everything", async ({ page }) => {
  await openSettings(page);
  await page.evaluate(() => {
    localStorage.setItem("spoolsync:prefs", JSON.stringify({ lowOnly: true }));
    localStorage.setItem("spoolsync:match-decisions", JSON.stringify({}));
    localStorage.setItem("color-theme", "dark");
  });
  await page.reload();
  const saved = page.getByRole("region", { name: "Saved in this browser" });
  await expect(saved.getByText("Match answers", { exact: true })).toBeVisible();
  await expect(saved.getByText("Preferences", { exact: true })).toBeVisible();

  await saved.getByRole("button", { name: "Forget Match answers" }).click();
  await expect(saved.getByText("Match answers", { exact: true })).toHaveCount(0);
  expect(await storageValue(page, "spoolsync:match-decisions")).toBeNull();
  await expect(saved.getByRole("button", { name: "Forget Preferences" })).toBeFocused();
  await expect(saved.getByRole("button", { name: "Reload the app" })).toBeVisible();

  await saved.getByRole("button", { name: "Forget everything" }).click();
  await expect(
    page.getByRole("heading", { name: "Forget everything SpoolSync saved?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep everything" }).click();
  expect(await storageValue(page, "spoolsync:prefs")).not.toBeNull();

  await saved.getByRole("button", { name: "Forget everything" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Forget everything" }).click();
  await expect(saved.getByText("Nothing is saved.")).toBeVisible();
  expect(await storageValue(page, "spoolsync:prefs")).toBeNull();
  expect(await storageValue(page, "color-theme")).toBeNull();
});

test("a backup downloads, is reviewed before restoring, and never restores tokens", async ({
  page,
}) => {
  await openSettings(page);
  await page.evaluate(() => localStorage.setItem("spoolsync:low-stock-percent", "25"));
  const backup = page.getByRole("region", { name: "Backup and restore" });

  const downloadPromise = page.waitForEvent("download");
  await backup.getByRole("button", { name: "Download backup" }).click();
  expect((await downloadPromise).suggestedFilename()).toMatch(
    /^spoolsync-backup-\d{4}-\d{2}-\d{2}\.json$/,
  );

  await backup.getByLabel("Backup file to restore").setInputFiles({
    name: "spoolsync-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "spoolsync-backup",
        version: 1,
        exportedAt: "2026-11-01T00:00:00.000Z",
        entries: {
          "spoolsync:palette": "teal",
          "spoolsync:spoolman-token": "synthetic-token",
        },
      }),
    ),
  });
  await expect(backup.getByText("1 entry will be skipped")).toBeVisible();
  await expect(backup.getByRole("button", { name: "Restore now" })).toBeFocused();
  await backup.getByRole("radio", { name: /Replace/ }).check();
  await backup.getByRole("button", { name: "Restore now" }).click();
  await expect(backup.getByText(/Restored 1 setting/)).toBeVisible();

  expect(await storageValue(page, "spoolsync:palette")).toBe("teal");
  expect(await storageValue(page, "spoolsync:low-stock-percent")).toBeNull();
  expect(await storageValue(page, "spoolsync:spoolman-token")).toBeNull();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "teal");
  await expect(
    page.getByRole("region", { name: "Appearance" }).getByRole("radio", { name: "Teal" }),
  ).toBeChecked();
});

test("release notes load on request and fall back to the saved copy offline", async ({ page }) => {
  // The running version must be listed, or the panel reports unreleased changes instead.
  let running = "0.0.0";
  const markdown = () =>
    [
      "# Changelog",
      "",
      "## [99.0.0](https://github.com/example/compare/v98.0.0...v99.0.0) (2026-11-02)",
      "",
      "### Features",
      "",
      "* **web:** synthetic release note",
      "",
      `## [${running}](https://github.com/example/compare/v0.0.0...v${running}) (2026-01-02)`,
      "",
      "### Features",
      "",
      "* **web:** older release note",
      "",
    ].join("\n");
  let online = true;
  let requests = 0;
  await page.route("https://raw.githubusercontent.com/**", (route) => {
    requests++;
    return online ? route.fulfill({ body: markdown(), contentType: "text/plain" }) : route.abort();
  });

  await openSettings(page);
  const changelog = page.getByRole("region", { name: "What’s new" });
  await expect(changelog.getByText(/You are running SpoolSync v\d+\.\d+\.\d+/)).toBeVisible();
  running =
    (
      (await changelog.getByText(/You are running SpoolSync v/).innerText()).match(
        /v(\d+\.\d+\.\d+)/,
      ) ?? []
    )[1] ?? running;
  expect(requests).toBe(0);

  await changelog.getByRole("button", { name: "Show release notes" }).click();
  await expect(changelog.getByText("synthetic release note")).toBeVisible();
  await expect(
    changelog.getByText("A newer version, 99.0.0, is available.", {
      exact: false,
    }),
  ).toBeVisible();

  online = false;
  await changelog.getByRole("button", { name: "Check again" }).click();
  await expect(changelog.getByText(/Showing the copy saved on/)).toBeVisible();
  await expect(changelog.getByText("synthetic release note")).toBeVisible();

  await changelog.getByLabel("Search release notes").fill("nothing like this");
  await expect(changelog.getByText("No release notes match", { exact: false })).toBeVisible();
});

test("settings fit a 390px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  await expect(page.getByRole("region", { name: "Appearance" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("settings search stays visible after using a mobile section shortcut", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSettings(page);

  const search = page.getByRole("searchbox", { name: "Search settings" });
  const navigation = page.getByRole("navigation").filter({ has: search });
  await navigation.getByRole("button", { name: "Sync history", exact: true }).click();
  const heading = page.getByRole("heading", { name: "Sync history", exact: true });
  await expect(heading).toBeFocused();
  await expect(search).toBeInViewport({ ratio: 0.95 });
  await expect
    .poll(
      async () =>
        (await heading.boundingBox())!.y -
        (await navigation.evaluate((element) => element.getBoundingClientRect().bottom)),
    )
    .toBeGreaterThanOrEqual(0);

  await search.click();
  await search.fill("Sync history");
  await expect(heading).toBeVisible();
  await expect(page.getByRole("heading", { name: "Appearance", exact: true })).toBeHidden();
  await search.press("Escape");
  await expect(page.getByRole("heading", { name: "Appearance", exact: true })).toBeVisible();
});
