import { strictValuesEqual, type PlannedUpdate } from "@spoolsync/core/core/compare";
import type { ApplyLogEntry, ComparableField, LoadResult } from "@spoolsync/core/core/model";
import type { RollbackDocument, RollbackPlan } from "@spoolsync/core/workflow";

import { filterRollbackChanges } from "./history-rollback";

export const rollbackOutcomeStatuses = ["restored", "skipped", "failed", "unverified"] as const;
type Outcome = (typeof rollbackOutcomeStatuses)[number];
export const rollbackOutcomeLabels = {
  restored: "Restored",
  skipped: "Skipped",
  failed: "Failed",
  unverified: "Unverified",
} satisfies Record<Outcome, string>;
type RestoreField = PlannedUpdate["changes"][number];

export interface RollbackOutcome extends RestoreField {
  sourceId: string;
  label: string;
  status: Outcome;
  reason: string;
}

const keyFor = (id: string, field: ComparableField | null) => JSON.stringify([id, field]);
const keyOf = ({ sourceId, field }: Pick<RollbackOutcome, "sourceId" | "field">) =>
  keyFor(sourceId, field);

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
    restoredAfterFailure: firstFailures.filter(({ second }) => second?.status === "restored")
      .length,
    stillFailed: firstFailures.filter(({ second }) => second?.status === "failed").length,
  };
}

export function attemptedRollbackFields(changes: readonly PlannedUpdate[]): ReadonlySet<string> {
  return new Set(
    changes.flatMap(({ spool, changes }) =>
      changes.map(({ field }) => keyFor(spool.sourceId, field)),
    ),
  );
}

function skipReason(plan: RollbackPlan) {
  const reasons = new Map(
    plan.skipped.map(({ sourceId, field, reason }) => [keyFor(sourceId, field), reason]),
  );
  return (id: string, field: ComparableField) =>
    reasons.get(keyFor(id, field)) ?? reasons.get(keyFor(id, null));
}

export function initialRollbackOutcomes(
  document: RollbackDocument,
  plan: RollbackPlan,
): RollbackOutcome[] {
  const reason = skipReason(plan);
  return document.updates.flatMap(({ sourceId, label, changes }) =>
    changes.map(({ field, after, before }) => ({
      sourceId,
      label,
      field,
      from: after,
      to: before,
      status: "skipped",
      reason: reason(sourceId, field) ?? "Not selected for restore.",
    })),
  );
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
    if (
      !current ||
      (!strictValuesEqual(current[field], from) && !strictValuesEqual(current[field], to))
    ) {
      return {
        ...row,
        status: "skipped",
        reason: current
          ? "The server now has a different value."
          : "The spool is no longer in Spoolman.",
      };
    }
    if (strictValuesEqual(current[field], to)) return { ...row, status: "restored", reason: "" };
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

export function prepareRollbackRetry(outcomes: readonly RollbackOutcome[], plan: RollbackPlan) {
  const eligible = new Map(
    filterRollbackChanges(plan.changes, "", "").flatMap(({ spool, items }) =>
      items.map(({ field, key }) => [keyFor(spool.sourceId, field), key] as const),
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
  return { selected, results };
}
