import { strictValuesEqual, type PlannedUpdate } from "@spoolsync/core/core/compare";
import type { ApplyLogEntry, ComparableField, LoadResult } from "@spoolsync/core/core/model";
import type { RollbackDocument, RollbackPlan } from "@spoolsync/core/workflow";

import { filterRollbackChanges } from "./history-rollback";

type Outcome = "restored" | "skipped" | "failed" | "unverified";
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
  attempted: readonly PlannedUpdate[],
  inventory: LoadResult | undefined,
  log: readonly ApplyLogEntry[],
): RollbackOutcome[] {
  const evidence = new Map(
    log.filter((entry) => !entry.ok).map((entry) => [entry.groupId, entry.message]),
  );
  const spools = inventory && new Map(inventory.spools.map((spool) => [spool.sourceId, spool]));
  const results = new Map<string, Pick<RollbackOutcome, "status" | "reason">>();
  for (const { spool, groupId, changes } of attempted) {
    const current = spools?.get(spool.sourceId);
    for (const { field, from, to } of changes) {
      let result: Pick<RollbackOutcome, "status" | "reason">;
      if (!spools) {
        result = { status: "unverified", reason: "SpoolSync couldn’t read back this field." };
      } else if (
        !current ||
        (!strictValuesEqual(current[field], from) && !strictValuesEqual(current[field], to))
      ) {
        result = {
          status: "skipped",
          reason: current
            ? "The server now has a different value."
            : "The spool is no longer in Spoolman.",
        };
      } else if (strictValuesEqual(current[field], to)) {
        result = { status: "restored", reason: "" };
      } else {
        result = {
          status: "failed",
          reason:
            evidence.get(groupId) ??
            evidence.get("") ??
            "The field still has its pre-rollback value.",
        };
      }
      results.set(keyFor(spool.sourceId, field), result);
    }
  }
  return outcomes.map((row) => ({ ...row, ...results.get(keyOf(row)) }));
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
