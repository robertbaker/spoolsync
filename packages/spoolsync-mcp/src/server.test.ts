import { describe, expect, test } from "bun:test";

import { APP_ROUTES, buildAppUrl, parseAppRoute } from "./routes";

describe("mcp routes", () => {
  test("covers all Svelte app routes and round-trips query params", () => {
    expect(APP_ROUTES).toContain("inventory");
    expect(APP_ROUTES).toContain("settings");
    const url = buildAppUrl(5173, "load", { sample: "1" });
    expect(url).toBe("http://127.0.0.1:5173/#/load?sample=1");
    expect(parseAppRoute(url)).toBe("load");
  });
});
