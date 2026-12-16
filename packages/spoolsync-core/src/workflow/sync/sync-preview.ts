import {
  SOURCE_FIELDS,
  changeParts,
  compareGroup,
  defaultResolution,
  omitExcluded,
  openConflicts,
  strictValuesEqual,
  type RecordEdits,
} from "../../core/compare";
import type { GroupResolution, PlannedChange } from "../../core/comparison/types";
import type { SpoolGroup } from "../../core/match";
import {
  isWritableSource,
  SOURCE_IDS,
  type ComparableField,
  type SourceId,
} from "../../core/model";
import { planSync } from "../../planner";
import { planHealthCorrections, type HealthCorrection } from "../health/health-corrections";
import { spoolKey } from "../spool-key";
import { restrictSelectionHistory, type SelectionHistory } from "./selection-history";
import { matchesSpoolSearch, spoolFilterKey } from "./spool-filters";
import type { SyncSession } from "./sync-session";

export function syncGroupTitle(group: SpoolGroup): string {
  const spool = SOURCE_IDS.map((source) => group.members[source]).find(Boolean);
  return spool
    ? [spool.vendor, spool.material, spool.name].filter(Boolean).join(" · ") ||
        `${spool.source} ${spool.sourceId}`
    : "Unlabelled spool";
}

export function reviewGroups(
  groups: readonly SpoolGroup[],
  search: string,
  spoolId: string | null,
) {
  const needle = search.trim().toLocaleLowerCase();
  const matching = needle
    ? groups.filter(
        (group) =>
          syncGroupTitle(group).toLocaleLowerCase().includes(needle) ||
          Object.values(group.members).some((spool) => matchesSpoolSearch(spool, needle)),
      )
    : groups;
  const linked =
    spoolId && !needle
      ? matching.find((group) =>
          Object.values(group.members).some((spool) => spoolKey(spool) === spoolId),
        )
      : undefined;
  return { matching, linked };
}

export function reviewCounts(session: Pick<SyncSession, "match" | "resolutions">) {
  const conflicts = new Map(
    session.match.groups.map((group) => [
      group.id,
      openConflicts(group, session.resolutions.get(group.id) ?? defaultResolution(group)).length,
    ]),
  );
  return {
    conflicts,
    conflictCount: conflicts.values().reduce((sum, count) => sum + count, 0),
    suggestionCount: session.match.suggestions.length,
  };
}

export function reviewFields(group: SpoolGroup, resolution: GroupResolution) {
  return compareGroup(group).map((item) => ({
    ...item,
    selected: item.options.findIndex(
      ({ value }) =>
        Object.hasOwn(resolution.values, item.field) &&
        strictValuesEqual(value, resolution.values[item.field]!),
    ),
  }));
}

export function spoolEditSources(group: SpoolGroup, field: ComparableField) {
  return SOURCE_IDS.filter((source) => {
    const spool = group.members[source];
    return (
      spool &&
      isWritableSource(source) &&
      SOURCE_FIELDS[source].has(field) &&
      !spool.unavailable?.includes(field)
    );
  });
}

export function buildWorkspacePlan(
  session: Pick<SyncSession, "loaded" | "match" | "resolutions" | "bulkEdits">,
  health: readonly HealthCorrection[] | null,
  recordEdits: RecordEdits = new Map(),
) {
  return health
    ? planHealthCorrections([...session.loaded.values()], health)
    : planSync(
        session.match.groups,
        session.resolutions,
        session.match.suggestions,
        session.bulkEdits(),
        recordEdits,
      );
}

export function summarizeApplyPlan(
  plan: ReadonlyMap<SourceId, PlannedChange[]>,
  excluded: ReadonlySet<string>,
) {
  const selected = omitExcluded(plan, excluded);
  return [...plan].flatMap(([source, changes]) => {
    if (!isWritableSource(source) || !changes.length) return [];
    const included = selected.get(source) ?? [];
    const updates = included.filter(({ kind }) => kind === "update").length;
    return [
      {
        source,
        changes,
        included,
        updates,
        creations: included.length - updates,
      },
    ];
  });
}

export function previewPlanSelection(
  changes: readonly PlannedChange[],
  search: string,
  excluded: ReadonlySet<string>,
  includedOnly: boolean,
) {
  const query = spoolFilterKey(search);
  const matching = changes.filter((change) => {
    if (!query) return true;
    if (change.kind === "update")
      return (
        matchesSpoolSearch(change.spool, query) ||
        `#${spoolFilterKey(change.spool.sourceId)}` === query
      );
    return spoolFilterKey(
      [change.values.vendor, change.values.material, change.values.name].filter(Boolean).join(" "),
    ).includes(query);
  });
  const keys = matching.flatMap(changeParts).map(({ key }) => key);
  const plan = new Map<SourceId, PlannedChange[]>();
  for (const change of matching) {
    const group = plan.get(change.source);
    if (group) group.push(change);
    else plan.set(change.source, [change]);
  }
  const visible = includedOnly ? [...omitExcluded(plan, excluded).values()].flat() : matching;
  return {
    visible,
    keys,
    includedCount: keys.filter((key) => !excluded.has(key)).length,
  };
}

export function restrictApplySelection(
  plan: ReadonlyMap<SourceId, PlannedChange[]>,
  selection: SelectionHistory,
): SelectionHistory {
  const keys = new Set(
    plan
      .values()
      .flatMap((changes) => changes.flatMap(changeParts))
      .map(({ key }) => key),
  );
  return restrictSelectionHistory(selection, keys);
}
