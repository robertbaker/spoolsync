import { expect, test } from "@playwright/test";

test.describe("install as an app", () => {
  test("links a valid manifest with installable icons", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBe("/manifest.webmanifest");
    const response = await request.get(href!);
    expect(response.ok()).toBe(true);
    expect(response.headers()["cache-control"]).toContain("no-cache");
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      name: "SpoolSync",
      display: "standalone",
      scope: "/",
      start_url: "/",
    });
    const sizes = manifest.icons.map((icon: { sizes: string; purpose: string }) => [
      icon.sizes,
      icon.purpose,
    ]);
    expect(sizes).toContainEqual(["192x192", "any"]);
    expect(sizes).toContainEqual(["512x512", "any"]);
    expect(sizes).toContainEqual(["512x512", "maskable"]);
    for (const icon of manifest.icons) {
      const file = await request.get(icon.src);
      expect(file.ok()).toBe(true);
      expect(file.headers()["content-type"]).toContain("image/png");
    }
    expect(await page.locator('link[rel="apple-touch-icon"]').getAttribute("href")).toBe(
      "/icons/apple-touch-icon.png",
    );
  });

  test("the Install button appears only when the browser offers installation", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Install" })).toBeHidden();
    await page.evaluate(() => {
      const w = window as unknown as { prompts: number };
      w.prompts = 0;
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(event, {
        prompt: async () => {
          w.prompts++;
        },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(event);
    });
    const install = page.getByRole("button", { name: "Install" });
    await expect(install).toBeVisible();
    await install.click();
    await expect(install).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { prompts: number }).prompts)).toBe(1);
  });

  test("the service worker saves the app shell and keeps it working offline", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.state;
    });
    // Precaching happens during install; wait for the versioned cache to hold the pages.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const names = (await caches.keys()).filter((name) => name.startsWith("spoolsync-"));
          if (names.length !== 1) return [];
          const cache = await caches.open(names[0]!);
          return (await cache.keys()).map((request) => new URL(request.url).pathname);
        }),
      )
      .toEqual(expect.arrayContaining(["/", "/cli", "/privacy", "/offline", "/favicon.svg"]));
    // The worker controls this page after it claims it.
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    // Cross-origin requests are never saved.
    await page.route("https://raw.githubusercontent.com/**", (route) =>
      route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        body: "## changelog",
      }),
    );
    await page.evaluate(() => fetch("https://raw.githubusercontent.com/x/y/main/CHANGELOG.md"));
    const origins = await page.evaluate(async () => {
      const found = new Set<string>();
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys())
          found.add(new URL(request.url).origin);
      return [...found];
    });
    expect(origins).toEqual([new URL(page.url()).origin]);

    await context.setOffline(true);
    // Going offline fires the browser's event, which shows the indicator.
    await expect(page.locator("#offline-indicator")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // A page that was never visited shows the offline page rather than a browser error.
    await page.goto("/resources/never-visited-page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You are offline");
    await context.setOffline(false);
  });
});
