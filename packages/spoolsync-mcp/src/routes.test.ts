import { describe, expect, test } from "bun:test";

import { APP_ROUTES, buildAppUrl, parseAppRoute } from "./routes";

describe("app routes", () => {
  test("includes every Svelte app destination and workflow route", () => {
    expect(APP_ROUTES).toEqual([
      "inventory",
      "insights",
      "load",
      "review",
      "apply",
      "tools",
      "workshop",
      "organize",
      "share",
      "settings",
    ]);
  });

  test("builds loopback hash URLs with optional query parameters", () => {
    expect(buildAppUrl(5173, "inventory")).toBe("http://127.0.0.1:5173/#/inventory");
    expect(buildAppUrl(4324, "apply", { from: "health" })).toBe(
      "http://127.0.0.1:4324/#/apply?from=health",
    );
    expect(buildAppUrl(5173, "review", { spool: "sp-1" })).toBe(
      "http://127.0.0.1:5173/#/review?spool=sp-1",
    );
  });

  test("parses active route names from app URLs", () => {
    expect(parseAppRoute("http://127.0.0.1:5173/")).toBe("inventory");
    expect(parseAppRoute("http://127.0.0.1:5173/#/insights")).toBe("insights");
    expect(parseAppRoute("http://127.0.0.1:5173/#/apply?from=health")).toBe("apply");
    expect(parseAppRoute("not a url")).toBe("inventory");
  });
});
