import { deriveCliChoices } from "@spoolsync/core/cli-choices";
import {
  changeParts,
  compareGroup,
  omitExcluded,
  type GroupResolution,
  type PlannedChange,
} from "@spoolsync/core/core/compare";
import type { MatchDecisions, MatchResult, SpoolGroup } from "@spoolsync/core/core/match";
import {
  SOURCE_LABELS,
  type LoadResult,
  type SourceId,
  type WritableSourceId,
} from "@spoolsync/core/core/model";

import { buildCliCommand, type CliCommand } from "~/scripts/sync/cli-command";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** The address that opens the app's sample walkthrough directly. */
export function appSampleLink(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/#/load?sample=1`;
}

/** Saved match answers outlive the tab, so they are counted where they can be reset. */
export function answersSummary(same: number, different: number): string {
  const total = same + different;
  return `You have answered ${plural(total, "possible match", "possible matches")} (${same} same, ${different} different). Answers are remembered in this browser.`;
}

/** Label of a bulk answer button, before and after its first (arming) click. */
export function bulkAnswerLabel(same: boolean, count: number, armed: boolean): string {
  if (armed) return `Click again to ${same ? "confirm" : "reject"} ${count} pairs`;
  return same ? `All ${count} are the same spool` : `All ${count} are different`;
}

/** Updates and new spools in a list of planned changes, as the Astro plan summary words them. */
export function changeCounts(changes: readonly PlannedChange[]): string {
  const updates = changes.filter((change) => change.kind === "update").length;
  return `${plural(updates, "update")}, ${changes.length - updates} new`;
}

export interface PlanSummaryInput {
  outputs: readonly { source: WritableSourceId; included: readonly PlannedChange[] }[];
  /** Spools that still have an open field conflict. */
  unresolved: number;
  /** Possible matches still waiting for an answer. */
  pending: number;
}

/** Plain text a person can paste into a note or a message; it never contains spool data. */
export function planSummaryText({ outputs, unresolved, pending }: PlanSummaryInput): string {
  const total = outputs.reduce((sum, { included }) => sum + included.length, 0);
  return [
    `SpoolSync plan: ${plural(total, "change")}`,
    ...outputs
      .filter(({ included }) => included.length)
      .map(({ source, included }) => `- ${SOURCE_LABELS[source]}: ${changeCounts(included)}`),
    ...(unresolved
      ? [`${plural(unresolved, "spool has", "spools have")} open conflicts left as they are`]
      : []),
    ...(pending
      ? [`${plural(pending, "possible match", "possible matches")} still to answer`]
      : []),
  ].join("\n");
}

/**
 * Sources whose included changes become a downloaded file. Bambuddy's CSV importer only creates
 * entries, so a Bambuddy file without creations has nothing to import.
 */
export function fileDownloadSources(
  outputs: readonly { source: WritableSourceId; included: readonly PlannedChange[] }[],
  remote: ReadonlySet<WritableSourceId>,
): WritableSourceId[] {
  return outputs
    .filter(
      ({ source, included }) =>
        !remote.has(source) &&
        included.length > 0 &&
        (source !== "bambuddy" || included.some((change) => change.kind === "create")),
    )
    .map(({ source }) => source);
}

export interface PlanCliInput {
  loaded: ReadonlyMap<SourceId, LoadResult>;
  match: MatchResult;
  resolutions: ReadonlyMap<string, GroupResolution>;
  decisions: MatchDecisions;
  /** The whole plan, before the person left any change out. */
  fullPlan: ReadonlyMap<SourceId, PlannedChange[]>;
  /** Change part keys left out of the plan. */
  excluded: ReadonlySet<string>;
}

/** The `spoolsync` command closest to the plan, and where it differs. */
export function planCliCommand(input: PlanCliInput): CliCommand {
  const { loaded, match, resolutions, decisions, fullPlan, excluded } = input;
  const plan = omitExcluded(fullPlan, excluded);
  const sources = [...loaded.keys()];
  const choices = deriveCliChoices(
    match.groups,
    resolutions,
    decisions,
    match.suggestions,
    plan,
    sources,
  );
  const excludedCount = [...fullPlan.values()]
    .flat()
    .flatMap((change) => changeParts(change))
    .filter((part) => excluded.has(part.key)).length;
  return buildCliCommand({ loaded, choices, plan, excludedCount });
}

/** Bulk resolution: every conflict this source takes part in keeps the source's value. */
export function takeSourceValues(
  group: SpoolGroup,
  source: SourceId,
  draft: GroupResolution,
): void {
  const member = group.members[source];
  if (!member) return;
  for (const comparison of compareGroup(group)) {
    if (
      comparison.kind === "conflict" &&
      comparison.options.some((option) => option.sources.includes(source))
    )
      draft.values[comparison.field] = member[comparison.field];
  }
}

/** Bulk resolution: a remaining-weight conflict keeps the lowest value. */
export function takeLowestRemaining(group: SpoolGroup, draft: GroupResolution): void {
  const comparison = compareGroup(group).find(
    (item) => item.field === "remainingWeight" && item.kind === "conflict",
  );
  if (!comparison) return;
  draft.values.remainingWeight = Math.min(
    ...comparison.options.map((option) => option.value as number),
  );
}

/** Bulk resolution: add the spool to a writable source that lacks it, unless a match is pending. */
export function addMissingTo(
  group: SpoolGroup,
  source: WritableSourceId,
  draft: GroupResolution,
  pendingGroupIds: ReadonlySet<string>,
): void {
  if (pendingGroupIds.has(group.id)) return;
  if (!group.members[source] && !draft.createIn.includes(source)) draft.createIn.push(source);
}
