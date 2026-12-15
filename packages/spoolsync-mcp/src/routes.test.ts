import { describe, expect, test } from "bun:test";

import { APP_ORIGIN, APP_ROUTES, buildAppUrl, parseAppRoute } from "./routes";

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

  test("builds hash URLs on the hosted app with optional query parameters", () => {
    expect(APP_ORIGIN).toBe("https://app.spoolsync.com");
    expect(buildAppUrl("inventory")).toBe("https://app.spoolsync.com/#/inventory");
    expect(buildAppUrl("apply", { from: "health" })).toBe(
      "https://app.spoolsync.com/#/apply?from=health",
    );
    expect(buildAppUrl("review", { spool: "sp-1" })).toBe(
      "https://app.spoolsync.com/#/review?spool=sp-1",
    );
  });

  test("parses active route names from app URLs", () => {
    expect(parseAppRoute("https://app.spoolsync.com/")).toBe("inventory");
    expect(parseAppRoute("https://app.spoolsync.com/#/insights")).toBe("insights");
    expect(parseAppRoute("https://app.spoolsync.com/#/apply?from=health")).toBe("apply");
    expect(parseAppRoute("not a url")).toBe("inventory");
  });
});
