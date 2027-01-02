import { expect, test } from "bun:test";

import { changeParts } from "../../core/comparison/exclusions";
import type { LoadResult } from "../../core/model";
import { makeSpool } from "../../core/testing";
import { buildRollback, planRollback } from "./rollback";
import { executeRollback } from "./rollback-execution";
import {
  attemptedRollbackFields,
  initialRollbackOutcomes,
  latestRollbackFailures,
  pendingRollbackOutcomes,
  prepareRollbackRetry,
  reconcilePendingRollback,
  selectedRetryOutcomes,
  verifyRollbackOutcomes,
} from "./rollback-outcomes";
import type { RollbackAttempt } from "./rollback-report";
import { selectedRollbackChanges } from "./rollback-selection";

const inventory = (...spools: LoadResult["spools"]): LoadResult => ({
  source: "spoolman",
  loadedAt: "2026-12-11T00:00:00.000Z",
  spools,
  warnings: [],
});

const afterWrite = makeSpool("spoolman", "41", {
  location: "Shelf B",
  remainingWeight: 700,
  comment: "Updated",
});
const document = buildRollback(
  "spoolman",
  [
    {
      kind: "update",
      source: "spoolman",
      groupId: "original",
      spool: afterWrite,
      links: {},
      changes: [
        { field: "location", from: "Shelf A", to: "Shelf B" },
        { field: "remainingWeight", from: 640, to: 700 },
        { field: "comment", from: null, to: "Updated" },
      ],
    },
  ],
  { target: "Spoolman", now: new Date("2026-12-11T00:00:00.000Z") },
);
const initialPlan = planRollback(document, inventory(afterWrite), { exact: true });
const outcomes = initialRollbackOutcomes(document, initialPlan);
const allAttempted = attemptedRollbackFields(initialPlan.changes);
const selection = new Set(initialPlan.changes.flatMap(changeParts).map(({ key }) => key));

test("execution records a pending attempt before the write and verifies the same attempt after readback", async () => {
  const current = inventory(afterWrite);
  const review = { inventory: current, plan: initialPlan };
  const records: RollbackAttempt[] = [];
  const time = ["2026-12-11T00:01:00.000Z", "2026-12-11T00:02:00.000Z"];
  const result = await executeRollback(document, review, selection, {
    load: async () => review,
    isActive: () => true,
    now: () => time.shift()!,
    createId: () => "attempt-5",
    record: (attempt) => records.push(attempt),
    async write({ recheck, checkpoint }) {
      expect(await recheck()).toBe(true);
      expect(records).toHaveLength(0);
      checkpoint();
      expect(records[0]).toMatchObject({ id: "attempt-5", pending: true });
      expect(records[0]?.outcomes.every(({ status }) => status === "unverified")).toBe(true);
      return {
        inventory: inventory({
          ...afterWrite,
          location: "Shelf A",
          remainingWeight: 640,
          comment: null,
        }),
        log: [{ groupId: "rollback:41", ok: true, message: "Restored" }],
      };
    },
  });
  expect(result).toEqual({ kind: "completed", succeeded: true });
  expect(records[1]).toMatchObject({ id: "attempt-5", updatedAt: "2026-12-11T00:02:00.000Z" });
  expect(records[1]?.pending).toBeUndefined();
  expect(records[1]?.outcomes.map(({ status }) => status)).toEqual([
    "restored",
    "restored",
    "restored",
  ]);
});

test("execution refuses dispatch when the confirmed selection no longer matches the fresh plan", async () => {
  const current = inventory(afterWrite);
  const changed = inventory({ ...afterWrite, location: "Shelf C" });
  const fresh = { inventory: changed, plan: planRollback(document, changed, { exact: true }) };
  const result = await executeRollback(
    document,
    { inventory: current, plan: initialPlan },
    selection,
    {
      load: async () => fresh,
      isActive: () => true,
      now: () => {
        throw new Error("An attempt must not be started");
      },
      createId: () => {
        throw new Error("An attempt must not be started");
      },
      record: () => {
        throw new Error("An attempt must not be recorded");
      },
      async write({ recheck }) {
        expect(await recheck()).toBe(false);
        return {};
      },
    },
  );
  expect(result).toEqual({ kind: "changed", review: fresh });
});

test("execution stops before dispatch if saving the pending attempt fails", async () => {
  const review = { inventory: inventory(afterWrite), plan: initialPlan };
  const storageError = new Error("Rollback history storage is full");
  let dispatched = false;
  const result = await executeRollback(document, review, selection, {
    load: async () => review,
    isActive: () => true,
    now: () => "2026-12-11T00:01:00.000Z",
    createId: () => "failed-save",
    record: () => {
      throw storageError;
    },
    async write({ recheck, checkpoint }) {
      expect(await recheck()).toBe(true);
      try {
        checkpoint();
        dispatched = true;
        return { log: [{ groupId: "rollback:41", ok: true, message: "Restored" }] };
      } catch (error) {
        expect(error).toBe(storageError);
        return { log: [{ groupId: "", ok: false, message: storageError.message }] };
      }
    },
  });
  expect(dispatched).toBe(false);
  expect(result).toEqual({ kind: "checkpoint-failed", error: storageError });
});

test("pending rollback readback verifies changes that landed without assuming an in-flight field failed", () => {
  const pending = pendingRollbackOutcomes(outcomes, allAttempted);
  expect(pending.map(({ status }) => status)).toEqual(["unverified", "unverified", "unverified"]);
  const readback = inventory({
    ...afterWrite,
    location: "Shelf A",
    comment: "Someone edited this",
  });
  expect(
    reconcilePendingRollback(pending, readback).map(({ field, status }) => [field, status]),
  ).toEqual([
    ["location", "restored"],
    ["remainingWeight", "unverified"],
    ["comment", "skipped"],
  ]);
});

test("unavailable retry fields have reasons and deferred failures remain retryable after a partial retry", () => {
  const first = verifyRollbackOutcomes(outcomes, allAttempted, inventory(afterWrite));
  const commentChanged = { ...afterWrite, comment: "Someone edited this" };
  const plan = planRollback(document, inventory(commentChanged), { exact: true });
  const retry = prepareRollbackRetry(first, plan);
  expect(retry.selected.size).toBe(2);
  expect(retry.results.find(({ field }) => field === "comment")).toMatchObject({
    status: "skipped",
    reason: expect.stringContaining("changed again"),
  });
  const checked = selectedRollbackChanges(retry.changes, new Set([[...retry.selected][0]!]));
  const attempted = attemptedRollbackFields(checked);
  const second = verifyRollbackOutcomes(
    selectedRetryOutcomes(retry.results, attempted),
    attempted,
    inventory({ ...commentChanged, location: "Shelf A" }),
  );
  expect(second.map(({ field, status }) => [field, status])).toEqual([
    ["location", "restored"],
    ["comment", "skipped"],
  ]);
  expect(
    latestRollbackFailures([{ outcomes: first }, { outcomes: second }]).map(({ field }) => field),
  ).toEqual(["remainingWeight"]);
  const separateRestore = verifyRollbackOutcomes(
    initialRollbackOutcomes(document, plan),
    attempted,
    inventory({ ...commentChanged, location: "Shelf A" }),
  );
  expect(
    latestRollbackFailures([{ outcomes: first }, { outcomes: separateRestore }]).map(
      ({ field }) => field,
    ),
  ).toEqual(["remainingWeight"]);
});
