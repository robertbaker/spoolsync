import type { PlannedUpdate } from "../../core/comparison/types";
import type { ApplyLogEntry, LoadResult } from "../../core/model";
import type { RollbackDocument, RollbackPlan } from "./rollback";
import {
  attemptedRollbackFields,
  initialRollbackOutcomes,
  pendingRollbackOutcomes,
  prepareRollbackRetry,
  reconcilePendingRollback,
  selectedRetryOutcomes,
  unverifiedRollbackFields,
  verifyRollbackOutcomes,
  type RollbackOutcome,
} from "./rollback-outcomes";
import type { RollbackAttempt } from "./rollback-report";
import {
  rollbackChangesKey,
  rollbackSelectionConflicts,
  selectedRollbackChanges,
} from "./rollback-selection";

export interface RollbackReview {
  inventory: LoadResult;
  plan: RollbackPlan;
}

export interface RollbackWrite {
  inventory: LoadResult;
  changes: PlannedUpdate[];
  /** Run after confirmation, before any backup or remote write. */
  recheck(): Promise<boolean>;
  /** Run after backup succeeds, immediately before dispatch. */
  checkpoint(): void;
}

interface RollbackExecution {
  load(): Promise<RollbackReview>;
  write(request: RollbackWrite): Promise<{
    log?: readonly ApplyLogEntry[];
    inventory?: LoadResult;
  }>;
  now(): string;
  createId(): string;
  isActive(): boolean;
  record(attempt: RollbackAttempt): void;
}

type RestoreResult =
  | { kind: "completed"; succeeded: boolean }
  | { kind: "changed"; review: RollbackReview }
  | { kind: "recheck-failed"; error: unknown }
  | { kind: "checkpoint-failed"; error: unknown }
  | { kind: "blocked" }
  | { kind: "cancelled" };

export async function executeRollback(
  document: RollbackDocument,
  reviewed: RollbackReview,
  selection: ReadonlySet<string>,
  execution: RollbackExecution,
  retry?: readonly RollbackOutcome[],
): Promise<RestoreResult> {
  const changes = selectedRollbackChanges(reviewed.plan.changes, selection);
  if (rollbackSelectionConflicts(changes).length) return { kind: "blocked" };
  if (!changes.length) return { kind: "cancelled" };

  const attempted = attemptedRollbackFields(changes);
  let baseline = initialRollbackOutcomes(document, reviewed.plan);
  let interrupted: RestoreResult = { kind: "cancelled" };
  let pending: RollbackAttempt | undefined;
  const { inventory, log } = await execution.write({
    inventory: reviewed.inventory,
    changes,
    async recheck() {
      try {
        const fresh = await execution.load();
        if (!execution.isActive()) return false;
        const selected = selectedRollbackChanges(fresh.plan.changes, selection);
        if (
          rollbackChangesKey(selected) !== rollbackChangesKey(changes) ||
          rollbackSelectionConflicts(selected).length
        ) {
          interrupted = { kind: "changed", review: fresh };
          return false;
        }
        changes.splice(0, changes.length, ...selected);
        baseline = retry
          ? selectedRetryOutcomes(prepareRollbackRetry(retry, fresh.plan).results, attempted)
          : initialRollbackOutcomes(document, fresh.plan);
        return true;
      } catch (error) {
        interrupted = { kind: "recheck-failed", error };
        return false;
      }
    },
    checkpoint() {
      const at = execution.now();
      const attempt: RollbackAttempt = {
        id: execution.createId(),
        kind: retry ? "retry" : "rollback",
        at,
        updatedAt: at,
        pending: true,
        outcomes: pendingRollbackOutcomes(baseline, attempted),
        messages: [],
      };
      try {
        execution.record(attempt);
      } catch (error) {
        interrupted = { kind: "checkpoint-failed", error };
        throw error;
      }
      pending = attempt;
    },
  });
  if (!log || !pending) return interrupted;
  execution.record({
    ...pending,
    pending: undefined,
    updatedAt: execution.now(),
    outcomes: verifyRollbackOutcomes(baseline, attempted, inventory, log),
    messages: log.map(({ message }) => message),
  });
  return { kind: "completed", succeeded: log.some(({ ok }) => ok) };
}

export function verifyRollbackAttempt(
  attempt: RollbackAttempt,
  inventory: LoadResult,
  updatedAt: string,
  automatic: boolean,
): RollbackAttempt {
  const outcomes = automatic
    ? reconcilePendingRollback(attempt.outcomes, inventory)
    : verifyRollbackOutcomes(
        attempt.outcomes,
        unverifiedRollbackFields(attempt.outcomes),
        inventory,
      );
  return {
    ...attempt,
    outcomes,
    updatedAt,
    pending: automatic && unverifiedRollbackFields(outcomes).size ? true : undefined,
  };
}
