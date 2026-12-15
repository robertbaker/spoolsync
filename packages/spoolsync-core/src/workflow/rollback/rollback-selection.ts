import { rollbackWeightConflict } from "../../adapters/spoolman/rollback-selection";
import { changeParts, omitExcluded } from "../../core/comparison/exclusions";
import type { PlannedUpdate } from "../../core/comparison/types";
import type { ComparableField } from "../../core/model";
import { matchesSpoolSearch, spoolFilterKey } from "../sync/spool-filters";

export function selectedRollbackChanges(
  changes: PlannedUpdate[],
  selected: ReadonlySet<string>,
): PlannedUpdate[] {
  const excluded = new Set(
    changes
      .flatMap(changeParts)
      .map(({ key }) => key)
      .filter((key) => !selected.has(key)),
  );
  return (omitExcluded(new Map([["spoolman", changes]]), excluded).get("spoolman") ?? []).filter(
    (change): change is PlannedUpdate => change.kind === "update",
  );
}

export function rollbackChangesKey(changes: readonly PlannedUpdate[]): string {
  return JSON.stringify(changes.map(({ spool, changes }) => [spool.sourceId, changes]));
}

export function filterRollbackChanges(
  changes: readonly PlannedUpdate[],
  search: string,
  field: ComparableField | "",
  selected?: ReadonlySet<string>,
) {
  const query = spoolFilterKey(search);
  return changes.flatMap((change) => {
    const { spool } = change;
    if (!matchesSpoolSearch(spool, query) && `#${spoolFilterKey(spool.sourceId)}` !== query)
      return [];
    const items = changeParts(change).flatMap(({ field: partField, key }, index) => {
      const item = change.changes[index];
      return item &&
        partField === item.field &&
        (!field || item.field === field) &&
        (!selected || selected.has(key))
        ? [{ ...item, key }]
        : [];
    });
    return items.length ? [{ groupId: change.groupId, spool, items }] : [];
  });
}

export function rollbackSelectionConflicts(changes: readonly PlannedUpdate[]) {
  return changes.flatMap((change) => {
    const reason = rollbackWeightConflict(change);
    return reason ? [{ sourceId: change.spool.sourceId, reason }] : [];
  });
}
