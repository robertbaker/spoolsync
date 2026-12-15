import type { RollbackOutcome } from "./rollback-outcomes";

type AttemptKind = "rollback" | "retry" | "earlier";

export interface RollbackAttempt {
  id: string;
  kind: AttemptKind;
  outcomes: readonly RollbackOutcome[];
  messages: readonly string[];
  at: string;
  updatedAt: string;
  pending?: true;
}

export interface RollbackReport {
  attempts: readonly RollbackAttempt[];
}

/** Keep the exported report independent of the browser's storage schema. */
export function serializeRollbackReport(rollbackId: string, report: RollbackReport): string {
  return JSON.stringify(
    {
      format: "spoolsync-rollback-report",
      version: 1,
      rollbackId,
      attempts: report.attempts,
    },
    null,
    2,
  );
}
