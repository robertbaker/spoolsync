import { expect, test } from "@playwright/test";

test.describe("Smoke", () => {
  test("the home page loads", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("the site may only connect to itself and the changelog", async ({ page, request }) => {
    const policy = "connect-src 'self' https://raw.githubusercontent.com;";
    expect((await request.get("/")).headers()["content-security-policy"]).toContain(policy);
    await page.goto("/");
    const meta = page.locator('meta[http-equiv="content-security-policy"]');
    expect(await meta.getAttribute("content")).toContain(policy);
  });

  test("the old inventory pages redirect to the app", async ({ request }) => {
    for (const [path, screen] of [
      ["/load?sample=1", "load?sample=1"],
      ["/sync", "review"],
      ["/inventory", "inventory"],
      ["/connections", "load"],
    ] as const) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(301);
      expect(response.headers()["location"]).toBe(`https://app.spoolsync.com/#/${screen}`);
    }
  });
});
