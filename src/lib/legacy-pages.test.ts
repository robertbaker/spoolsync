import { expect, test } from "bun:test";

import { legacyPageTarget } from "./legacy-pages";

const target = (path: string) =>
  legacyPageTarget(new URL(path, "https://www.spoolsync.com"), "https://app.spoolsync.com/");

test("old inventory pages map to the app screen that replaced them", () => {
  expect(target("/load")).toBe("https://app.spoolsync.com/#/load");
  expect(target("/sync/")).toBe("https://app.spoolsync.com/#/review");
  expect(target("/inventory.html")).toBe("https://app.spoolsync.com/#/inventory");
  expect(target("/connections")).toBe("https://app.spoolsync.com/#/load");
});

test("only the parameters the app reads are carried into its hash", () => {
  expect(target("/load?sample=1&setup=1")).toBe("https://app.spoolsync.com/#/load?sample=1");
  expect(target("/sync?spool=spoolman%3A4%2F2")).toBe(
    "https://app.spoolsync.com/#/review?spool=spoolman%3A4%2F2",
  );
});

test("other paths are left alone", () => {
  expect(target("/loading")).toBeNull();
  expect(target("/resources/load")).toBeNull();
});
