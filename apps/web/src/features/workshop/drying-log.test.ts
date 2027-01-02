import { beforeEach, expect, test } from "bun:test";

import {
  DRYING_LOG_KEY,
  MAX_DRYING_LOG,
  daysSince,
  driedText,
  dryingSpoolKey,
  forgetDried,
  isoDay,
  markDried,
  readDryingLog,
  sanitizeDryingLog,
} from "./drying-log";

beforeEach(() => localStorage.clear());

const now = new Date(2026, 11, 11, 15, 30);

test("drying days are local calendar days", () => {
  expect(isoDay(now)).toBe("2026-12-11");
  expect(daysSince("2026-12-11", now)).toBe(0);
  expect(daysSince("2026-12-01", now)).toBe(10);
  expect(daysSince("2027-01-01", now)).toBe(0);
  expect(daysSince("yesterday", now)).toBeNull();
  expect(daysSince("2026-02-29", now)).toBeNull();
  expect(daysSince("2024-02-29", new Date(2024, 2, 1))).toBe(1);
});

test("drying text reads naturally", () => {
  expect(driedText(undefined, now)).toBe("No drying recorded");
  expect(driedText("2026-12-11", now)).toBe("Dried today");
  expect(driedText("2026-12-10", now)).toBe("Dried yesterday");
  expect(driedText("2026-11-11", now)).toBe("Dried 30 days ago");
});

test("two servers reusing the same native spool ID keep separate drying records", () => {
  const spool = { source: "spoolman", sourceId: "1" } as const;
  const main = dryingSpoolKey(spool, { origin: "api", connectionId: "https://main.test" });
  const other = dryingSpoolKey(spool, { origin: "api", connectionId: "https://other.test" });
  const file = dryingSpoolKey(spool, { origin: "file" });
  expect(file).toBe("spoolman:1");
  markDried(file, "2026-12-01");
  markDried(main, "2026-12-11");
  expect(readDryingLog().get(main)).toBe("2026-12-11");
  expect(readDryingLog().get(other)).toBeUndefined();
  expect(readDryingLog().get(file)).toBe("2026-12-01");
});

test("damaged storage keeps only well-formed entries, within the limit", () => {
  expect(sanitizeDryingLog("nope").size).toBe(0);
  const log = sanitizeDryingLog([
    ["spoolman:1", "2026-12-01"],
    ["spoolman:2", "not a day"],
    ["", "2026-12-01"],
    ["spoolman:3", "2026-13-45"],
    ["spoolman:1", "2026-04-31"],
    "junk",
  ]);
  expect([...log]).toEqual([["spoolman:1", "2026-12-01"]]);
  const many = Array.from({ length: MAX_DRYING_LOG + 5 }, (_, index) => [
    `spoolman:${index}`,
    "2026-12-01",
  ]);
  const capped = sanitizeDryingLog(many);
  expect(capped.size).toBe(MAX_DRYING_LOG);
  expect(capped.has("spoolman:0")).toBe(false);
  expect(capped.has(`spoolman:${MAX_DRYING_LOG + 4}`)).toBe(true);
});

test("marking and forgetting a drying day persist in local storage", () => {
  expect(markDried("spoolman:1", "2026-12-01")?.get("spoolman:1")).toBe("2026-12-01");
  expect(markDried("spoolman:1", "2026-12-11")?.get("spoolman:1")).toBe("2026-12-11");
  expect(markDried("spoolman:2", "bad")).toBeNull();
  expect(markDried("spoolman:1", "2026-02-30")).toBeNull();
  expect(readDryingLog().get("spoolman:1")).toBe("2026-12-11");
  expect(forgetDried("spoolman:1")?.size).toBe(0);
  expect(localStorage.getItem(DRYING_LOG_KEY)).toBeNull();
});
