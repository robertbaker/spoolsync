import { expect, test } from "bun:test";

import type { LoadResult } from "../../core/model";
import { makeSpool } from "../../core/testing";
import { rollbackFieldKey } from "./rollback";
import {
  compareRollbackOutcomes,
  verifyRollbackOutcomes,
  type RollbackOutcome,
} from "./rollback-outcomes";

test("separates earlier failures that were restored, failed again, or need review", () => {
  const weight: RollbackOutcome = {
    sourceId: "41",
    label: "Midnight PLA",
    field: "remainingWeight",
    from: 700,
    to: 640,
    status: "failed",
    reason: "Temporary failure",
  };
  const location: RollbackOutcome = {
    ...weight,
    field: "location",
    from: "Shelf B",
    to: "Shelf A",
  };
  const omitted: RollbackOutcome = { ...weight, sourceId: "42", label: "Bright PLA" };
  const skipped: RollbackOutcome = { ...location, sourceId: "43" };
  const unchecked: RollbackOutcome = { ...weight, sourceId: "44" };
  const laterOnly: RollbackOutcome = { ...location, sourceId: "45", status: "unverified" };
  const comparison = compareRollbackOutcomes(
    [weight, location, omitted, skipped, unchecked],
    [
      { ...weight, status: "restored", reason: "" },
      location,
      { ...skipped, status: "skipped" },
      { ...unchecked, status: "unverified" },
      laterOnly,
    ],
  );
  expect(comparison.restoredAfterFailure.map(({ field }) => [field.sourceId, field.field])).toEqual(
    [["41", "remainingWeight"]],
  );
  expect(comparison.stillFailed.map(({ field }) => [field.sourceId, field.field])).toEqual([
    ["41", "location"],
  ]);
  expect(comparison.needsReview.map(({ field }) => field.sourceId)).toEqual(["42", "43", "44"]);
  expect(comparison.rows.map(({ first, second }) => [first?.status, second?.status])).toEqual([
    ["failed", "restored"],
    ["failed", "failed"],
    ["failed", undefined],
    ["failed", "skipped"],
    ["failed", "unverified"],
    [undefined, "unverified"],
  ]);
});

test("a value restored in the server's own spelling counts as restored, not as a different value", () => {
  const row: RollbackOutcome = {
    sourceId: "41",
    label: "Midnight PLA",
    field: "location",
    from: "Shelf B",
    to: "Shelf A",
    status: "unverified",
    reason: "",
  };
  const attempted = new Set([rollbackFieldKey("41", "location")]);
  const read = (location: string): LoadResult => ({
    source: "spoolman",
    loadedAt: "2026-12-11T00:00:00.000Z",
    spools: [makeSpool("spoolman", "41", { location })],
    warnings: [],
  });
  const status = (location: string) =>
    verifyRollbackOutcomes([row], attempted, read(location))[0]!.status;
  expect(status("Shelf A")).toBe("restored");
  expect(status(" shelf a ")).toBe("restored");
  expect(status("Shelf B")).toBe("failed");
  expect(status("Shelf C")).toBe("skipped");
});
