import { expect, test } from "bun:test";

import type { LoadResult } from "../../core/model";
import { makeSpool } from "../../core/testing";
import { checkInventoryHealth, spoolIssues } from "./health";
import {
  healthCorrectionCandidates,
  planHealthCorrection,
  planHealthCorrections,
} from "./health-corrections";

const complete = { location: "Shelf 1" };

test("multiple health issues on one source record are combined into a single update", () => {
  const results: LoadResult[] = [
    {
      source: "spoolman",
      loadedAt: "now",
      warnings: [],
      spools: [
        makeSpool("spoolman", "1", { remainingWeight: null, location: null }),
        makeSpool("spoolman", "2", { remainingWeight: 1050, location: "Shelf A" }),
      ],
    },
  ];
  const plan = planHealthCorrections(results, [
    { issue: "over-initial", spoolKeys: new Set(["spoolman:2"]), value: 950 },
    { issue: "missing-location", spoolKeys: new Set(["spoolman:1"]), value: "Shelf B" },
    { issue: "missing-weight", spoolKeys: new Set(["spoolman:1"]), value: 450 },
  ]);
  expect(plan.get("spoolman")).toMatchObject([
    {
      groupId: "spoolman:1",
      changes: [
        { field: "location", from: null, to: "Shelf B" },
        { field: "remainingWeight", from: null, to: 450 },
      ],
    },
    { groupId: "spoolman:2", changes: [{ field: "remainingWeight", from: 1050, to: 950 }] },
  ]);
});

test("a complete spool has no issues", () => {
  expect(spoolIssues(makeSpool("spoolman", "1", complete))).toEqual([]);
});

test("lists missing fields, treating blank text as missing", () => {
  const spool = makeSpool("spoolman", "1", {
    vendor: "  ",
    material: null,
    colors: [],
    remainingWeight: null,
    location: null,
  });
  expect(spoolIssues(spool)).toEqual([
    "missing-weight",
    "missing-color",
    "missing-vendor",
    "missing-material",
    "missing-location",
  ]);
});

test("flags impossible values but not zero or unknown", () => {
  const issues = (overrides: Parameters<typeof makeSpool>[2]) =>
    spoolIssues(makeSpool("spoolman", "1", { ...complete, ...overrides }));
  expect(issues({ remainingWeight: 1200 })).toEqual(["over-initial"]);
  expect(issues({ remainingWeight: -5 })).toEqual(["negative-weight"]);
  expect(issues({ remainingWeight: Number.NaN })).toEqual(["invalid-number"]);
  expect(issues({ initialWeight: Infinity })).toEqual(["invalid-number"]);
  expect(issues({ remainingWeight: 0 })).toEqual([]);
  expect(issues({ initialWeight: null })).toEqual([]);
});

test("counts each spool once per issue across services", () => {
  const results: LoadResult[] = [
    {
      source: "spoolman",
      warnings: [],
      loadedAt: "now",
      spools: [makeSpool("spoolman", "1"), makeSpool("spoolman", "2", complete)],
    },
    {
      source: "spoolio",
      warnings: [],
      loadedAt: "now",
      spools: [makeSpool("spoolio", "a", { location: null, remainingWeight: -1 })],
    },
  ];
  const report = checkInventoryHealth(results);
  expect(report.spools).toBe(3);
  expect(report.affected).toBe(2);
  expect(report.counts["missing-location"]).toBe(2);
  expect(report.counts["negative-weight"]).toBe(1);
  expect(report.byKey.get("spoolio:a")).toEqual(["missing-location", "negative-weight"]);
  expect(report.byKey.has("spoolman:2")).toBe(false);
});

test("a bulk health plan edits only selected source records and rejects an over-full replacement", () => {
  const results: LoadResult[] = [
    {
      source: "spoolio",
      loadedAt: "now",
      warnings: [],
      spools: [
        makeSpool("spoolio", "a", { crossIds: { spoolmanId: 1 }, remainingWeight: null }),
        makeSpool("spoolio", "b", { remainingWeight: null, initialWeight: 250 }),
      ],
    },
    {
      source: "spoolman",
      loadedAt: "now",
      warnings: [],
      spools: [makeSpool("spoolman", "1", { remainingWeight: null })],
    },
  ];
  const correction = {
    issue: "missing-weight",
    spoolKeys: new Set(["spoolio:a", "spoolio:b"]),
    value: 0,
  } as const;
  const plan = planHealthCorrection(results, correction);
  expect([...plan.keys()]).toEqual(["spoolio"]);
  expect(plan.get("spoolio")).toMatchObject([
    { groupId: "spoolio:a", links: {}, changes: [{ field: "remainingWeight", from: null, to: 0 }] },
    { groupId: "spoolio:b", links: {}, changes: [{ field: "remainingWeight", from: null, to: 0 }] },
  ]);
  expect(planHealthCorrection(results, { ...correction, value: 251 }).size).toBe(0);
});

test("bulk health eligibility checks adapter fields and which weight is invalid", () => {
  const results: LoadResult[] = [
    {
      source: "spoolio",
      loadedAt: "now",
      warnings: [],
      spools: [makeSpool("spoolio", "a", { location: null })],
    },
    {
      source: "spoolman",
      loadedAt: "now",
      warnings: [],
      spools: [
        makeSpool("spoolman", "1", { emptySpoolWeight: -5, location: null }),
        makeSpool("spoolman", "2", { remainingWeight: -2, location: "Shelf A" }),
        makeSpool("spoolman", "3", { location: null, unavailable: ["location"] }),
      ],
    },
  ];
  expect(
    healthCorrectionCandidates(results, "negative-weight").map((spool) => spool.sourceId),
  ).toEqual(["2"]);
  const plan = planHealthCorrection(results, {
    issue: "missing-location",
    spoolKeys: new Set(["spoolio:a", "spoolman:1", "spoolman:3"]),
    value: " Shelf B ",
  });
  expect([...plan.keys()]).toEqual(["spoolman"]);
  expect(plan.get("spoolman")).toMatchObject([
    { groupId: "spoolman:1", changes: [{ field: "location", from: null, to: "Shelf B" }] },
  ]);
});
