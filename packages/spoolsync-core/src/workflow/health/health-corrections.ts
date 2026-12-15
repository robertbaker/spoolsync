import { sanitizeBulkEdit, MAX_EDIT_GRAMS } from "../../core/comparison/edits";
import { SOURCE_FIELDS } from "../../core/comparison/fields";
import { buildPlan } from "../../core/comparison/plan";
import type { FieldValue, PlannedChange } from "../../core/comparison/types";
import { groupKey } from "../../core/matching/keys";
import type { SpoolGroup } from "../../core/matching/types";
import {
  isWritableSource,
  type CommonSpool,
  type ComparableField,
  type LoadResult,
  type SourceId,
} from "../../core/model";
import { spoolKey } from "../spool-key";
import { spoolIssues, type HealthIssue } from "./health";

export const HEALTH_CORRECTION_FIELDS = {
  "missing-weight": "remainingWeight",
  "missing-location": "location",
  "negative-weight": "remainingWeight",
  "invalid-number": "remainingWeight",
  "over-initial": "remainingWeight",
} as const satisfies Partial<Record<HealthIssue, "remainingWeight" | "location">>;

export type CorrectableHealthIssue = keyof typeof HEALTH_CORRECTION_FIELDS;

export interface HealthCorrection {
  issue: CorrectableHealthIssue;
  spoolKeys: ReadonlySet<string>;
  value: string | number;
}

export function healthCorrectionCandidates(
  results: readonly LoadResult[],
  issue: CorrectableHealthIssue,
): CommonSpool[] {
  const field = HEALTH_CORRECTION_FIELDS[issue];
  return results.flatMap(({ spools }) =>
    spools.filter((spool) => {
      if (!isWritableSource(spool.source) || !SOURCE_FIELDS[spool.source].has(field)) return false;
      if (spool.unavailable?.includes(field) || !spoolIssues(spool).includes(issue)) return false;
      // These findings can also describe the empty spool or full weight. This correction only
      // edits the remaining filament, so those records need a different fix.
      const grams = spool.remainingWeight;
      if (issue === "negative-weight") return grams !== null && Number.isFinite(grams) && grams < 0;
      if (issue === "invalid-number") return grams !== null && !Number.isFinite(grams);
      return true;
    }),
  );
}

export function healthCorrectionWeightLimit(spools: readonly CommonSpool[]): number {
  return spools.reduce((limit, { initialWeight }) => {
    if (initialWeight === null || !Number.isFinite(initialWeight) || initialWeight < 0)
      return limit;
    return Math.min(limit, initialWeight);
  }, MAX_EDIT_GRAMS);
}

/** Plan only the selected source records and field, without inheriting cross-source sync choices. */
export function planHealthCorrection(
  results: readonly LoadResult[],
  correction: HealthCorrection,
): Map<SourceId, PlannedChange[]> {
  return planHealthCorrections(results, [correction]);
}

/** Combine fixes into one update per source record, in inventory order. */
export function planHealthCorrections(
  results: readonly LoadResult[],
  corrections: readonly HealthCorrection[],
): Map<SourceId, PlannedChange[]> {
  const edits = new Map<string, Partial<Record<ComparableField, FieldValue>>>();
  const eligibleByIssue = new Map<CorrectableHealthIssue, Map<string, CommonSpool>>();
  for (const correction of corrections) {
    let eligible = eligibleByIssue.get(correction.issue);
    if (!eligible) {
      eligible = new Map(
        healthCorrectionCandidates(results, correction.issue).map((spool) => [
          spoolKey(spool),
          spool,
        ]),
      );
      eligibleByIssue.set(correction.issue, eligible);
    }
    const candidates = eligible;
    const spools = correction.spoolKeys
      .values()
      .map((key) => candidates.get(key))
      .filter((spool) => spool !== undefined)
      .toArray();
    const field = HEALTH_CORRECTION_FIELDS[correction.issue];
    const value = sanitizeBulkEdit({ [field]: correction.value })?.[field];
    if (
      value === undefined ||
      (typeof value === "number" && value > healthCorrectionWeightLimit(spools))
    ) {
      continue;
    }
    for (const spool of spools) {
      const key = spoolKey(spool);
      edits.set(key, { ...edits.get(key), [field]: value });
    }
  }
  const groups = results.flatMap(({ spools }) =>
    spools.flatMap((spool): SpoolGroup[] => {
      const key = spoolKey(spool);
      if (!edits.has(key)) return [];
      return [{ id: groupKey([key]), members: { [spool.source]: spool }, status: "single" }];
    }),
  );
  return buildPlan(groups, new Map(), undefined, undefined, edits);
}
