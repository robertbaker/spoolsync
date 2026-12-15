import { expect, test } from "bun:test";

import { DEFAULT_LOW_STOCK } from "../core/stock";
import { makeSpool } from "../core/testing";
import {
  clampLimit,
  healthReportAnswer,
  inventoryStatsAnswer,
  listSpoolsAnswer,
  NO_DECISIONS,
} from "./inventory-queries";

test("clampLimit falls back for unusable values and caps large ones", () => {
  expect(clampLimit(undefined, 30, 100)).toBe(30);
  expect(clampLimit("abc", 30, 100)).toBe(30);
  expect(clampLimit(-5, 30, 100)).toBe(30);
  expect(clampLimit(7.9, 30, 100)).toBe(7);
  expect(clampLimit(500, 30, 100)).toBe(100);
});

test("listSpoolsAnswer on no inventories returns an empty page", () => {
  expect(listSpoolsAnswer([], { query: "pla" }, DEFAULT_LOW_STOCK)).toEqual({
    totalMatched: 0,
    returned: 0,
    spools: [],
  });
});

test("inventory stats count a linked physical spool once across all groupings", () => {
  const crossIds = { spoolmanId: 1, tigertagUid: "TigerData_synthetic" };
  const spools = [
    makeSpool("spoolman", "1", { crossIds, remainingWeight: null }),
    makeSpool("tigertag", "TigerData_synthetic", { crossIds, remainingWeight: 350 }),
  ];
  const inventories = spools.map((spool) => ({
    source: spool.source,
    spools: [spool],
    warnings: [],
    loadedAt: "2026-01-01T00:00:00Z",
  }));
  for (const group of ["material", "brand", "source", "location"]) {
    expect(inventoryStatsAnswer(inventories, group, NO_DECISIONS)).toMatchObject({
      totalSpools: 1,
      totalRemainingG: 350,
      breakdown: [{ spools: 1, remainingG: 350 }],
    });
  }
  expect(inventoryStatsAnswer(inventories, "source", NO_DECISIONS).breakdown[0]?.name).toBe(
    "TigerTag",
  );
});

test("healthReportAnswer names the valid ids for an unknown issue and still filters known ones", () => {
  const inventory = {
    source: "spoolman" as const,
    spools: [makeSpool("spoolman", "1", { location: null })],
    warnings: [],
    loadedAt: "2026-01-01T00:00:00Z",
  };
  const unknown = healthReportAnswer([inventory], { issue: "missing-wieght" }) as {
    error?: string;
    validIssues?: string[];
  };
  expect(unknown.error).toContain("Unknown issue missing-wieght");
  expect(unknown.validIssues).toContain("missing-weight");
  const known = healthReportAnswer([inventory], { issue: "missing-location" }) as {
    findings: unknown[];
  };
  expect(known.findings).toHaveLength(1);
  expect(healthReportAnswer([inventory], {})).toHaveProperty("findings");
});
