import { beforeEach, expect, test } from "bun:test";

import { parseRollback } from "@spoolsync/core/workflow";

import { SYNC_ROLLBACK_RESULTS_KEY } from "~/lib/browser/storage/sync-history";

import { readRollbackReport, saveRollbackAttempt } from "./rollback-report-storage";

const at = "2026-12-11T12:00:00.000Z";
const documentText = JSON.stringify({
  format: "spoolsync-rollback",
  version: 1,
  createdAt: at,
  source: "spoolman",
  service: "Spoolman",
  target: "Spoolman",
  note: "",
  creations: [],
  updates: [
    {
      sourceId: "12",
      label: "Test PLA",
      changes: [
        { field: "remainingWeight", before: 600, after: 700 },
        { field: "location", before: "Shelf A", after: "Shelf B" },
      ],
    },
  ],
});
const rollback = {
  id: "write-a",
  identity: "http://spoolman.test",
  document: parseRollback(documentText),
};

beforeEach(() => localStorage.removeItem(SYNC_ROLLBACK_RESULTS_KEY));

test("keeps an older cumulative report when a new retry is saved", () => {
  localStorage.setItem(
    SYNC_ROLLBACK_RESULTS_KEY,
    JSON.stringify([
      {
        id: rollback.id,
        identity: rollback.identity,
        document: documentText,
        updatedAt: at,
        messages: [],
        rows: [
          ["failed", "Temporary failure"],
          ["skipped", "Not selected"],
        ],
      },
    ]),
  );
  const previous = readRollbackReport(rollback.id)!.report.attempts[0]!;
  expect(previous.kind).toBe("earlier");
  const weight = previous.outcomes[0]!;
  const retry = {
    id: "retry-a",
    kind: "retry" as const,
    at,
    updatedAt: at,
    messages: [],
    outcomes: [{ ...weight, status: "restored" as const, reason: "" }],
  };
  expect(saveRollbackAttempt(rollback, retry)).toBe(true);
  const attempts = readRollbackReport(rollback.id)!.report.attempts;
  expect(attempts).toEqual([previous, retry]);
  expect(saveRollbackAttempt(rollback, { ...retry, updatedAt: "2026-12-11T12:01:00.000Z" })).toBe(
    true,
  );
  expect(readRollbackReport(rollback.id)!.report.attempts).toHaveLength(2);
});

test("stores a pending attempt before any result and replaces it when the same attempt finishes", () => {
  const pending = {
    id: "pending-a",
    kind: "rollback" as const,
    at,
    updatedAt: at,
    pending: true as const,
    messages: [],
    outcomes: [
      {
        sourceId: "12",
        label: "Test PLA",
        field: "location" as const,
        from: "Shelf B",
        to: "Shelf A",
        status: "unverified" as const,
        reason: "Restore was confirmed. Waiting to check Spoolman.",
      },
    ],
  };
  expect(saveRollbackAttempt(rollback, pending)).toBe(true);
  expect(readRollbackReport(rollback.id)?.report.attempts).toEqual([pending]);
  const { pending: _pending, ...saved } = pending;
  const finished = {
    ...saved,
    outcomes: pending.outcomes.map((row) => ({ ...row, status: "restored" as const, reason: "" })),
  };
  expect(saveRollbackAttempt(rollback, finished)).toBe(true);
  const attempts = readRollbackReport(rollback.id)?.report.attempts;
  expect(attempts).toHaveLength(1);
  expect(attempts?.[0]).toMatchObject(finished);
});
