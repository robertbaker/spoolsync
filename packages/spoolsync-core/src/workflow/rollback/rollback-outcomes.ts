import { changeParts } from "../../core/comparison/exclusions";
import { strictValuesEqual } from "../../core/comparison/record-edits";
import type { PlannedUpdate } from "../../core/comparison/types";
import { valuesEqual } from "../../core/comparison/values";
import type { ApplyLogEntry, ComparableField, FieldChange, LoadResult } from "../../core/model";
import {
  rollbackDocumentFields,
  rollbackFieldKey,
  type RollbackDocument,
  type RollbackPlan,
} from "./rollback";
import { selectedRollbackChanges } from "./rollback-selection";

export const rollbackOutcomeStatuses = ["restored", "skipped", "failed", "unverified"] as const;
type Outcome = (typeof rollbackOutcomeStatuses)[number];

export interface RollbackOutcome extends FieldChange {
  sourceId: string;
  label: string;
  status: Outcome;
  reason: string;
}

const keyOf = ({ sourceId, field }: Pick<RollbackOutcome, "sourceId" | "field">) =>
  rollbackFieldKey(sourceId, field);
const notSelectedReason = "Not selected for restore.";

export function compareRollbackOutcomes(
  first: readonly RollbackOutcome[],
  second: readonly RollbackOutcome[],
) {
  const firstByField = new Map(first.map((row) => [keyOf(row), row]));
  const secondByField = new Map(second.map((row) => [keyOf(row), row]));
  const fields = new Map([...firstByField, ...secondByField]);
  const rows = [...fields].map(([key, field]) => ({
    key,
    field,
    first: firstByField.get(key),
    second: secondByField.get(key),
  }));
  const firstFailures = rows.filter(({ first }) => first?.status === "failed");
  return {
    rows,
    restoredAfterFailure: firstFailures.filter(({ second }) => second?.status === "restored"),
    stillFailed: firstFailures.filter(({ second }) => second?.status === "failed"),
    needsReview: firstFailures.filter(
      ({ second }) => !second || second.status === "skipped" || second.status === "unverified",
    ),
  };
}

export function attemptedRollbackFields(changes: readonly PlannedUpdate[]): ReadonlySet<string> {
  return new Set(
    changes.flatMap(({ spool, changes }) =>
      changes.map(({ field }) => rollbackFieldKey(spool.sourceId, field)),
    ),
  );
}

function skipReason(plan: RollbackPlan) {
  const reasons = new Map(
    plan.skipped.map(({ sourceId, field, reason }) => [rollbackFieldKey(sourceId, field), reason]),
  );
  return (id: string, field: ComparableField) =>
    reasons.get(rollbackFieldKey(id, field)) ?? reasons.get(rollbackFieldKey(id, null));
}

export function initialRollbackOutcomes(
  document: RollbackDocument,
  plan: RollbackPlan,
): RollbackOutcome[] {
  const reason = skipReason(plan);
  return rollbackDocumentFields(document).map((field) => ({
    ...field,
    status: "skipped",
    reason: reason(field.sourceId, field.field) ?? notSelectedReason,
  }));
}

export function verifyRollbackOutcomes(
  outcomes: readonly RollbackOutcome[],
  attempted: ReadonlySet<string>,
  inventory: LoadResult | undefined,
  log: readonly ApplyLogEntry[] = [],
): RollbackOutcome[] {
  const evidence = new Map(
    log.filter((entry) => !entry.ok).map((entry) => [entry.groupId, entry.message]),
  );
  const spools = inventory && new Map(inventory.spools.map((spool) => [spool.sourceId, spool]));
  return outcomes.map((row): RollbackOutcome => {
    if (!attempted.has(keyOf(row))) return row;
    const { sourceId, field, from, to } = row;
    const current = spools?.get(sourceId);
    if (!spools) {
      return { ...row, status: "unverified", reason: "SpoolSync couldn’t read back this field." };
    }
    // A server may store the restored value in its own spelling or precision ("shelf a"). That is
    // the restore, unless the value also reads as the pre-rollback one.
    const isRestored =
      !!current &&
      (strictValuesEqual(current[field], to) ||
        (valuesEqual(field, current[field], to, inventory.source) &&
          !valuesEqual(field, current[field], from, inventory.source)));
    if (
      !current ||
      (!isRestored &&
        !strictValuesEqual(current[field], from) &&
        !valuesEqual(field, current[field], from, inventory.source))
    ) {
      return {
        ...row,
        status: "skipped",
        reason: current
          ? "The server now has a different value."
          : "The spool is no longer in Spoolman.",
      };
    }
    if (isRestored) return { ...row, status: "restored", reason: "" };
    return {
      ...row,
      status: "failed",
      reason:
        evidence.get(`rollback:${sourceId}`) ??
        evidence.get("") ??
        "The field still has its pre-rollback value.",
    };
  });
}

export function unverifiedRollbackFields(
  outcomes: readonly RollbackOutcome[],
): ReadonlySet<string> {
  return new Set(outcomes.filter(({ status }) => status === "unverified").map(keyOf));
}

export function pendingRollbackOutcomes(
  outcomes: readonly RollbackOutcome[],
  attempted: ReadonlySet<string>,
): RollbackOutcome[] {
  return outcomes.map((row) =>
    attempted.has(keyOf(row))
      ? {
          ...row,
          status: "unverified",
          reason: "Restore was confirmed. Waiting to check Spoolman.",
        }
      : row,
  );
}

export function reconcilePendingRollback(
  outcomes: readonly RollbackOutcome[],
  inventory: LoadResult,
): RollbackOutcome[] {
  const verified = verifyRollbackOutcomes(outcomes, unverifiedRollbackFields(outcomes), inventory);
  // A request in flight during a refresh may finish after this read.
  return verified.map((row, index) => (row.status === "failed" ? outcomes[index]! : row));
}

export function latestRollbackFailures(
  attempts: readonly { outcomes: readonly RollbackOutcome[] }[],
) {
  const latest = new Map<string, RollbackOutcome>();
  for (const { outcomes } of attempts) {
    for (const row of outcomes) {
      if (row.status !== "skipped" || row.reason !== notSelectedReason) latest.set(keyOf(row), row);
    }
  }
  return [...latest.values()].filter(({ status }) => status === "failed");
}

export function selectedRetryOutcomes(
  outcomes: readonly RollbackOutcome[],
  attempted: ReadonlySet<string>,
): RollbackOutcome[] {
  return outcomes.filter((row) => row.status === "skipped" || attempted.has(keyOf(row)));
}

export function prepareRollbackRetry(outcomes: readonly RollbackOutcome[], plan: RollbackPlan) {
  const eligible = new Map(
    plan.changes.flatMap((change) =>
      changeParts(change).map(
        ({ field, key }) => [rollbackFieldKey(change.spool.sourceId, field ?? null), key] as const,
      ),
    ),
  );
  const reason = skipReason(plan);
  const selected = new Set<string>();
  const results = outcomes.map((row): RollbackOutcome => {
    if (row.status !== "failed") return row;
    const key = eligible.get(keyOf(row));
    if (key) {
      selected.add(key);
      return row;
    }
    return {
      ...row,
      status: "skipped",
      reason: reason(row.sourceId, row.field) ?? "This field is no longer eligible for restore.",
    };
  });
  return { selected, results, changes: selectedRollbackChanges(plan.changes, selected) };
}
