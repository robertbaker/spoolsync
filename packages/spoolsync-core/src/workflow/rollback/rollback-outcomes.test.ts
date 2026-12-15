import { expect, test } from "bun:test";

import { compareRollbackOutcomes, type RollbackOutcome } from "./rollback-outcomes";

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
