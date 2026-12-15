import { editReachesGroup } from "@spoolsync/core/core/compare";
import { SOURCE_IDS, type CommonSpool } from "@spoolsync/core/core/model";
import type { WeightUnit } from "@spoolsync/core/core/weight-units";
import { spoolKey } from "@spoolsync/core/workflow";
import type { SyncSession } from "@spoolsync/core/workflow";

import { gramsToUnit } from "~/features/units/units";
import { parseScaleInput } from "~/features/weigh-in/saved-tares";

/** What the weigh-in needs to know about one spool and the match group it sits in. */
export interface WeighInTarget {
  key: string;
  spool: CommonSpool;
  /** The group a staged weight is recorded against; `null` when the spool is in no group. */
  groupId: string | null;
  /** Whether some member is in a service that can store a changed remaining weight. */
  canStage: boolean;
  /** The first empty-spool weight any linked record gives. */
  recordedEmpty: number | null;
  /** The first full weight any linked record gives. */
  initial: number | null;
}

const firstPositive = (values: ReadonlyArray<number | null>): number | null =>
  values.find((value): value is number => value !== null && value > 0) ?? null;

/** Finds the spool with this key and its match group, as the Astro spool drawer did. */
export function weighInTarget(session: SyncSession, key: string): WeighInTarget | null {
  for (const group of session.match.groups) {
    const members = SOURCE_IDS.flatMap((source) => group.members[source] ?? []);
    const spool = members.find((member) => spoolKey(member) === key);
    if (!spool) continue;
    const columns = [spool, ...members.filter((member) => member !== spool)];
    return {
      key,
      spool,
      groupId: group.id,
      canStage: editReachesGroup(group, { remainingWeight: 0 }),
      recordedEmpty: firstPositive(columns.map((column) => column.emptySpoolWeight)),
      initial: firstPositive(columns.map((column) => column.initialWeight)),
    };
  }
  for (const inventory of session.loaded.values()) {
    const spool = inventory.spools.find((candidate) => spoolKey(candidate) === key);
    if (spool)
      return {
        key,
        spool,
        groupId: null,
        canStage: false,
        recordedEmpty: firstPositive([spool.emptySpoolWeight]),
        initial: firstPositive([spool.initialWeight]),
      };
  }
  return null;
}

/**
 * Stages a weighed remaining weight as a bulk edit on the spool's group, the way the Astro weigh-in
 * did, so it shows up in the Sync plan. Nothing is written to a service here. Returns whether the
 * plan changed.
 */
export function stageWeighIn(session: SyncSession, target: WeighInTarget, grams: number): boolean {
  if (!target.groupId || !target.canStage || !Number.isFinite(grams) || grams < 0) return false;
  return session.applyBulkEdit([target.groupId], { remainingWeight: grams }, "weigh-in") > 0;
}

/** A weight as the visitor would type it: in the display unit, no unit suffix, no grouping. */
export function weightInputValue(grams: number, unit: WeightUnit): string {
  const scale = unit === "oz" ? 100 : 10;
  return String(Math.round(gramsToUnit(grams, unit) * scale) / scale);
}

/** Re-expresses a typed weight in another unit, leaving text that is not a weight alone. */
export function convertTypedWeight(raw: string, from: WeightUnit, to: WeightUnit): string {
  if (from === to || raw.trim() === "") return raw;
  const grams = parseScaleInput(raw, from);
  return typeof grams === "number" ? weightInputValue(grams, to) : raw;
}
