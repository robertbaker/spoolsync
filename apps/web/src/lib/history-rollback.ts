import { loadSpoolman, rollbackWeightConflict } from "@spoolsync/core/adapters/spoolman";
import { changeParts, omitExcluded, type PlannedUpdate } from "@spoolsync/core/core/compare";
import type { ComparableField } from "@spoolsync/core/core/model";
import { planRollback } from "@spoolsync/core/workflow";

import { loadSpoolmanConnection } from "~/lib/browser/storage";

import { matchesSpoolSearch, spoolFilterKey } from "./spool-filters";
import type { readHistoryRollback } from "./write-history";

export type HistoryRollback = NonNullable<ReturnType<typeof readHistoryRollback>>;

export async function loadHistoryRollbackPreview(rollback: HistoryRollback) {
  const connection = loadSpoolmanConnection();
  if (connection?.baseUrl !== rollback.identity) {
    throw new Error(
      "Connect to the original Spoolman server in Add sources to review this rollback.",
    );
  }
  const inventory = await loadSpoolman(connection, { signal: AbortSignal.timeout(15_000) });
  if (
    inventory.connectionId !== rollback.identity ||
    loadSpoolmanConnection()?.baseUrl !== rollback.identity
  ) {
    throw new Error("The Spoolman connection changed. Reopen the rollback preview.");
  }
  const plan = planRollback(rollback.document, inventory, { exact: true });
  return { inventory, plan };
}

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
