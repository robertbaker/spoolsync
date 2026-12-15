import { BULK_EDIT_KEYS, strictValuesEqual } from "../../core/compare";
import type { BulkEditKey } from "../../core/compare";
import { recordKey, splitPairKey, type MatchDecisions, type SpoolGroup } from "../../core/match";
import {
  COMPARABLE_FIELDS,
  SOURCE_LABELS,
  type CommonSpool,
  type ComparableField,
  type FieldValue,
  type WritableSourceId,
} from "../../core/model";
import { matchesSpoolSearch, spoolFilterKey } from "./spool-filters";
import type { SyncHistoryEntry } from "./sync-history";
import { syncGroupTitle } from "./sync-preview";

type MatchChoice = "confirmed" | "separate" | "undecided";

type SearchableSpool = Parameters<typeof matchesSpoolSearch>[0];
export type SyncHistoryFilter = "all" | "match" | "field";

export type SyncHistoryChange = { spools: readonly SearchableSpool[] } & (
  | {
      kind: "match";
      key: string;
      title: string;
      from: MatchChoice;
      to: MatchChoice;
    }
  | {
      kind: "field";
      key: string;
      title: string;
      field: ComparableField;
      from?: FieldValue;
      to?: FieldValue;
    }
  | {
      kind: "create";
      key: string;
      title: string;
      source: WritableSourceId;
      from: boolean;
      to: boolean;
    }
  | {
      kind: "edit";
      key: string;
      title: string;
      field: BulkEditKey;
      from?: string | number | null;
      to?: string | number | null;
    }
);

export function filterSyncHistoryChanges(
  changes: readonly SyncHistoryChange[],
  search: string,
  filter: SyncHistoryFilter,
): readonly SyncHistoryChange[] {
  const query = spoolFilterKey(search);
  if (!query && filter === "all") return changes;
  return changes.filter(
    (change) =>
      (filter === "all" || change.kind === filter) &&
      (!query ||
        (query.startsWith("#")
          ? change.spools.some(({ sourceId }) => `#${spoolFilterKey(sourceId)}` === query)
          : spoolFilterKey(change.title).includes(query) ||
            change.spools.some((spool) => matchesSpoolSearch(spool, query)))),
  );
}

function matchChoices(decisions: MatchDecisions): Map<string, MatchChoice> {
  return new Map([
    ...decisions.rejected.map((pair) => [pair, "separate"] as const),
    ...decisions.confirmed.map((pair) => [pair, "confirmed"] as const),
  ]);
}

function recordTitle(spool: CommonSpool): string {
  const name = [spool.vendor, spool.material, spool.name].filter(Boolean).join(" · ");
  return [name, `${SOURCE_LABELS[spool.source]} #${spool.sourceId}`].filter(Boolean).join(" · ");
}

export function compareSyncHistory(
  current: SyncHistoryEntry,
  target: SyncHistoryEntry,
  spools: readonly CommonSpool[],
  groups: readonly SpoolGroup[],
): SyncHistoryChange[] {
  const changes: SyncHistoryChange[] = [];
  const previousMatches = matchChoices(current.decisions);
  const nextMatches = matchChoices(target.decisions);
  const records = new Map(spools.map((spool) => [recordKey(spool), spool]));
  for (const pair of new Set([...previousMatches.keys(), ...nextMatches.keys()])) {
    const from = previousMatches.get(pair) ?? "undecided";
    const to = nextMatches.get(pair) ?? "undecided";
    if (from === to) continue;
    const keys = splitPairKey(pair);
    const title =
      keys
        ?.map((key) => {
          const spool = records.get(key);
          return spool ? recordTitle(spool) : key;
        })
        .join(" ↔ ") ?? pair;
    const members = (keys ?? [])
      .map((key) => records.get(key))
      .filter((spool) => spool !== undefined);
    changes.push({
      kind: "match",
      key: pair,
      title,
      from,
      to,
      spools: members,
    });
  }

  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const changedGroups = new Set([
    ...current.resolutions.keys(),
    ...target.resolutions.keys(),
    ...current.bulkEdits.keys(),
    ...target.bulkEdits.keys(),
  ]);
  for (const id of changedGroups) {
    const group = groupsById.get(id);
    const title = group ? syncGroupTitle(group) : id;
    const members = group ? Object.values(group.members) : [];
    const previous = current.resolutions.get(id);
    const next = target.resolutions.get(id);
    for (const field of COMPARABLE_FIELDS) {
      const from = previous?.values[field];
      const to = next?.values[field];
      if (from === undefined || to === undefined ? from === to : strictValuesEqual(from, to))
        continue;
      changes.push({
        kind: "field",
        key: JSON.stringify([id, field]),
        title,
        field,
        from,
        to,
        spools: members,
      });
    }
    const sources = new Set([...(previous?.createIn ?? []), ...(next?.createIn ?? [])]);
    for (const source of sources) {
      const from = previous?.createIn.includes(source) ?? false;
      const to = next?.createIn.includes(source) ?? false;
      if (from !== to)
        changes.push({
          kind: "create",
          key: JSON.stringify([id, source]),
          title,
          spools: members,
          source,
          from,
          to,
        });
    }
    for (const field of BULK_EDIT_KEYS) {
      const from = current.bulkEdits.get(id)?.[field];
      const to = target.bulkEdits.get(id)?.[field];
      if (from !== to)
        changes.push({
          kind: "edit",
          key: JSON.stringify([id, "edit", field]),
          title,
          spools: members,
          field,
          from,
          to,
        });
    }
  }
  return changes;
}
