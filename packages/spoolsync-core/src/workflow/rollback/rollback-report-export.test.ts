import { expect, test } from "bun:test";

import { serializeRollbackReport, type RollbackAttempt } from "./rollback-report";

test("exports each attempt with timestamps, field values, results, and messages", () => {
  const rollback: RollbackAttempt = {
    id: "first",
    kind: "rollback",
    at: "2026-12-07T09:00:00.000Z",
    updatedAt: "2026-12-07T09:02:00.000Z",
    outcomes: [
      {
        sourceId: "41",
        label: "Midnight PLA",
        field: "location",
        from: "Shelf B",
        to: null,
        status: "failed",
        reason: "Spoolman was unavailable.",
      },
    ],
    messages: ["Could not connect."],
  };
  const retry: RollbackAttempt = {
    id: "second",
    kind: "retry",
    at: "2026-12-07T09:04:00.000Z",
    updatedAt: "2026-12-07T09:06:00.000Z",
    outcomes: rollback.outcomes.map((row) => ({ ...row, status: "restored", reason: "" })),
    messages: [],
  };
  expect(JSON.parse(serializeRollbackReport("write-id", { attempts: [rollback, retry] }))).toEqual({
    format: "spoolsync-rollback-report",
    version: 1,
    rollbackId: "write-id",
    attempts: [rollback, retry],
  });
});
