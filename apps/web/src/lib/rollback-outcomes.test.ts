import { expect, test } from "bun:test";

import { compareRollbackOutcomes, type RollbackOutcome } from "./rollback-outcomes";

test("distinguishes restored, still failed, and omitted fields across attempts", () => {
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
  const comparison = compareRollbackOutcomes(
    [weight, location, omitted],
    [{ ...weight, status: "restored", reason: "" }, location],
  );
  expect(comparison.restoredAfterFailure.map(({ field }) => [field.sourceId, field.field])).toEqual(
    [["41", "remainingWeight"]],
  );
  expect(comparison.stillFailed.map(({ field }) => [field.sourceId, field.field])).toEqual([
    ["41", "location"],
  ]);
  expect(comparison.rows.map(({ first, second }) => [first?.status, second?.status])).toEqual([
    ["failed", "restored"],
    ["failed", "failed"],
    ["failed", undefined],
  ]);
});
