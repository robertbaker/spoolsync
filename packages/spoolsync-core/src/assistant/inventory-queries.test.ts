import { expect, test } from "bun:test";

import { DEFAULT_LOW_STOCK, EMPTY_LOW_STOCK_OVERRIDES } from "../core/stock";
import { makeSpool } from "../core/testing";
import { emptyOrganizeState, organizeCards } from "../workflow/organize/organize";
import { organizeShelves } from "../workflow/organize/shelves";
import {
  clampLimit,
  healthReportAnswer,
  inventoryStatsAnswer,
  listSpoolsAnswer,
  NO_DECISIONS,
  openShelfSlots,
  reorderListAnswer,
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

test("low-stock answers honour saved overrides, as the app's screens do", () => {
  const spools = [
    makeSpool("spoolman", "1", { material: "PETG", initialWeight: 1000, remainingWeight: 300 }),
    makeSpool("spoolman", "2", { material: "PLA", initialWeight: 1000, remainingWeight: 300 }),
  ];
  const inventories = [
    { source: "spoolman" as const, spools, warnings: [], loadedAt: "2026-01-01T00:00:00Z" },
  ];
  const policy = {
    defaultPercent: 20,
    overrides: { ...EMPTY_LOW_STOCK_OVERRIDES, materials: { petg: 40 } },
  };
  const listed = listSpoolsAnswer(inventories, { lowStockOnly: true }, policy);
  expect(listed.spools.map((spool) => spool.key)).toEqual(["spoolman:1"]);
  const reorder = reorderListAnswer(inventories, undefined, NO_DECISIONS, policy, 20);
  expect(reorder.items.map((item) => item.spoolKey)).toEqual(["spoolman:1"]);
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

test("inventory stats preserve fractional weights across groupings", () => {
  const inventory = {
    source: "spoolman" as const,
    spools: [
      makeSpool("spoolman", "1", { material: "PLA", remainingWeight: 120.25 }),
      makeSpool("spoolman", "2", { material: "PETG", remainingWeight: 100.25 }),
    ],
    warnings: [],
    loadedAt: "2026-01-01T00:00:00Z",
  };
  const source = inventoryStatsAnswer([inventory], "source", NO_DECISIONS);
  const material = inventoryStatsAnswer([inventory], "material", NO_DECISIONS);
  expect(source.totalRemainingG).toBe(220.5);
  expect(material.totalRemainingG).toBe(220.5);
  expect(material.breakdown.map(({ remainingG }) => remainingG)).toEqual([120.25, 100.25]);
});

test("open slots stay within saved storage and include unlimited bins", () => {
  const state = {
    ...emptyOrganizeState(),
    layout: { Rack: { "Tier 1": 1 }, Tote: { "": 0 } },
    unitTypes: { Rack: "rack", Tote: "bin" },
  };
  const cards = organizeCards(
    [
      makeSpool("spoolman", "1", { location: "Rack - Tier 1, Slot 4" }),
      makeSpool("spoolman", "2", { location: "Retired rack - Tier 1, Slot 3" }),
      makeSpool("spoolman", "3", { location: "Tote" }),
    ],
    state,
  );
  const shelves = organizeShelves(cards, state.layout);
  expect(openShelfSlots(shelves, state, 10).map(({ location }) => location)).toEqual([
    "Rack - Tier 1, Slot 1",
    "Tote",
  ]);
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
