/**
 * Flashcard-style storage check: each spool gets a card with where it belongs, and the person
 * records whether it is there. Shared by the web app and CLI; both read and write the same progress
 * file, so a session can move between them.
 */
import Papa from "papaparse";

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
import { z } from "../../zod";
import { spoolKey } from "../spool-key";

export type OrganizeStatus = "placed" | "missing";

const decisionSchema = z.object({
  status: z.enum(["placed", "missing"]),
  /** The target location when the answer was given; a different target asks again. */
  location: z.string(),
  at: z.string(),
});

const count = z.number().int().min(1).max(100);

const storageTypeSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** Tiers of slots, a set of numbered boxes, or one open bin. */
  arrangement: z.enum(["shelf", "boxes", "bin"]),
  tiers: count,
  rows: z.number().int().min(1).max(26),
  /** Spools per row, the number of boxes, or how many spools a bin holds. */
  slots: count,
});

const arrangeConfigSchema = z.object({
  grouping: z.enum(["material-finish", "base-material", "exact-material", "brand", "none"]),
  sortBy: z
    .array(
      z.enum(["material-popular", "material-az", "color", "brand", "weight-asc", "weight-desc"]),
    )
    .min(1)
    .max(6),
  neutralsBack: z.boolean().default(false),
  smallSpoolsToBins: z.boolean().default(false),
});

const stateSchema = z.object({
  version: z.literal(1),
  /** Target locations by `source:id`, or by bare id when the plan did not name a service. */
  plan: z.record(z.string(), z.string()),
  /** Answers by `source:id`. */
  decisions: z.record(z.string(), decisionSchema),
  /** Slot counts by shelf and tier, so emptied and hand-added slots stay on the shelf map. */
  layout: z.record(z.string(), z.record(z.string(), z.number().int().min(0).max(1000))).default({}),
  /** Storage types the user defined, beside the built-in ones. */
  types: z.array(storageTypeSchema).default([]),
  /** The type each added storage unit was made from. */
  unitTypes: z.record(z.string(), z.string()).default({}),
  /** Slot locations locked against auto-arrange and placement. */
  lockedSlots: z.array(z.string()).default([]),
  /** Extra material families to prioritize for dryboxes. */
  dryMaterials: z.array(z.string().trim().min(1).max(32)).default([]),
  /** Custom display order for storage units; unlisted units sort after in natural order. */
  unitOrder: z.array(z.string()).default([]),
  /** Saved auto-arrange grouping and sort priority. */
  arrangeConfig: arrangeConfigSchema.optional(),
});

export type OrganizeDecision = z.infer<typeof decisionSchema>;
export type OrganizeState = z.infer<typeof stateSchema>;
export type StorageType = z.infer<typeof storageTypeSchema>;
export { storageTypeSchema };

export interface OrganizeCard {
  key: string;
  spool: CommonSpool;
  /** Where the spool belongs: the plan's location, else the one the inventory records. */
  target: string;
  status: OrganizeStatus | "pending";
}

export function emptyOrganizeState(): OrganizeState {
  return {
    version: 1,
    plan: {},
    decisions: {},
    layout: {},
    types: [],
    unitTypes: {},
    lockedSlots: [],
    dryMaterials: [],
    unitOrder: [],
  };
}

export function parseOrganizeState(text: string): OrganizeState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    throw new Error("The progress file is not valid JSON.");
  }
  const result = stateSchema.safeParse(parsed);
  if (!result.success) throw new Error("The file is not a SpoolSync organize progress file.");
  return result.data;
}

export function serializeOrganizeState(state: OrganizeState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

/** Exports the current storage plan as a CSV that `parseOrganizePlan` can read back. */
export function serializeOrganizePlan(cards: readonly OrganizeCard[]): string {
  const rows = cards.map(({ spool, target, status }) => ({
    Service: spool.source,
    ID: spool.sourceId,
    Brand: spool.vendor ?? "",
    Material: spool.material ?? "",
    Name: spool.name ?? "",
    "Current Location": spool.location?.trim() ?? "",
    "Target Location": target,
    Status: status,
  }));
  // Brand, name and location come from inventory files; a leading = + - @ must not become a formula.
  // `parseOrganizePlan` removes the apostrophe this adds.
  return `${Papa.unparse(rows, { newline: "\n", escapeFormulae: true })}\n`;
}

/** Takes off the apostrophe an exported plan puts before a cell that starts like a formula. */
const unguardFormula = (value: string | undefined) => value?.replace(/^'(?=[=+\-@\t\r])/, "");

const ID_HEADERS = ["id", "spool id"];
const LOCATION_HEADERS = ["suggested spoolman location", "target location", "location"];

/**
 * Reads a storage plan CSV. It needs an `ID` column and a location column; a `Service` column, when
 * present, keeps ids from different inventories apart. Rows without a location are ignored, except
 * in an exported plan (`Target Location` beside `Current Location`): a blank target on a spool that
 * has a current location means the arrange step cleared it, and stays cleared.
 */
export function parseOrganizePlan(text: string): Record<string, string> {
  const { data, errors, meta } = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().toLowerCase(),
  });
  if (errors.some((error) => error.type === "Quotes"))
    throw new Error("The plan CSV has malformed quoting.");
  const fields = meta.fields ?? [];
  const idField = ID_HEADERS.find((name) => fields.includes(name));
  const locationField = LOCATION_HEADERS.find((name) => fields.includes(name));
  if (!idField || !locationField)
    throw new Error("The plan needs an ID column and a Location column.");
  const plan = new Map<string, string>();
  for (const row of data) {
    const id = unguardFormula(row[idField])?.trim();
    const location = unguardFormula(row[locationField])?.trim();
    const cleared = locationField === "target location" && Boolean(row["current location"]?.trim());
    if (!id || (!location && !cleared)) continue;
    const service = row["service"]?.trim().toLowerCase();
    plan.set(service ? `${service}:${id}` : id, location ?? "");
  }
  return Object.fromEntries(plan);
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Cards for every unarchived spool, in shelf order so one location is finished at a time. */
export function organizeCards(
  spools: readonly CommonSpool[],
  state: OrganizeState,
): OrganizeCard[] {
  return spools
    .filter((spool) => !spool.archived)
    .map((spool): OrganizeCard => {
      const key = spoolKey(spool);
      const id = spool.sourceId;
      const target =
        (Object.hasOwn(state.plan, key) ? state.plan[key] : undefined) ??
        (Object.hasOwn(state.plan, id) ? state.plan[id] : undefined) ??
        spool.location?.trim() ??
        "";
      const decision = state.decisions[key];
      return {
        key,
        spool,
        target,
        status: decision && decision.location === target ? decision.status : "pending",
      };
    })
    .toSorted(
      (a, b) =>
        // Spools with no location go last.
        Number(!a.target) - Number(!b.target) ||
        collator.compare(a.target, b.target) ||
        collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
        collator.compare(a.spool.name ?? "", b.spool.name ?? "") ||
        collator.compare(a.key, b.key),
    );
}

export function decideOrganizeCard(
  state: OrganizeState,
  card: Pick<OrganizeCard, "key" | "target">,
  status: OrganizeStatus,
  now: Date,
): OrganizeState {
  return decideOrganizeCards(state, [card], status, now);
}

/** Records the same status for a group of spools in one undoable step. */
export function decideOrganizeCards(
  state: OrganizeState,
  cards: readonly Pick<OrganizeCard, "key" | "target">[],
  status: OrganizeStatus,
  now: Date,
): OrganizeState {
  if (cards.length === 0) return state;
  const at = now.toISOString();
  const decisions = { ...state.decisions };
  for (const card of cards) {
    decisions[card.key] = { status, location: card.target, at };
  }
  return { ...state, decisions };
}

export function clearOrganizeDecision(state: OrganizeState, key: string): OrganizeState {
  const { [key]: _removed, ...decisions } = state.decisions;
  return { ...state, decisions };
}

/** Clears all check-off answers while keeping the storage layout and planned moves. */
export function resetOrganizeDecisions(state: OrganizeState): OrganizeState {
  return { ...state, decisions: {} };
}

/** Clears all planned location overrides while keeping the storage layout and check-off answers. */
export function clearOrganizePlan(state: OrganizeState): OrganizeState {
  return { ...state, plan: {} };
}

export function organizeSummary(cards: readonly OrganizeCard[]) {
  const summary = { total: cards.length, placed: 0, missing: 0, pending: 0 };
  for (const card of cards) summary[card.status]++;
  return summary;
}

/**
 * Remaining filament length in meters from remaining weight (g), density (g/cm³), and diameter
 * (mm).
 */
export function estimatedFilamentMeters(
  spool: Pick<CommonSpool, "remainingWeight" | "density" | "diameter">,
): number | null {
  if (spool.remainingWeight == null || spool.remainingWeight <= 0) return null;
  const density = spool.density != null && spool.density > 0 ? spool.density : 1.24;
  const diameter = spool.diameter != null && spool.diameter > 0 ? spool.diameter : 1.75;
  const radius = diameter / 2;
  const area = Math.PI * radius * radius;
  return Math.round(spool.remainingWeight / density / area);
}

/** Remaining percentage (0-100) relative to initial weight (defaulting to 1000 g when unknown). */
export function spoolFillPercent(
  spool: Pick<CommonSpool, "remainingWeight" | "initialWeight">,
): number | null {
  if (spool.remainingWeight == null || spool.remainingWeight < 0) return null;
  const capacity =
    spool.initialWeight != null && spool.initialWeight > 0 ? spool.initialWeight : 1000;
  return Math.max(0, Math.min(100, Math.round((spool.remainingWeight / capacity) * 100)));
}

/** True when the card's target location differs from the spool's saved inventory location. */
export function isOrganizeMove(card: Pick<OrganizeCard, "spool" | "target">): boolean {
  return Boolean(card.target && card.target !== (card.spool.location?.trim() ?? ""));
}

/** Formats planned spool moves as a plain-text checklist for walking the filament room. */
export function formatOrganizeMoves(cards: readonly OrganizeCard[]): string {
  return cards
    .filter((card) => isOrganizeMove(card))
    .map(({ spool, target }) => {
      const name =
        [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || "Unnamed spool";
      const from = spool.location?.trim() || "(none)";
      return `[ ] #${spool.sourceId} ${name}: ${from} -> ${target}`;
    })
    .join("\n");
}

/** Cards whose brand, material, name, color, id or location contain every search word. */
export function findOrganizeCards(cards: readonly OrganizeCard[], query: string): OrganizeCard[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return cards.filter(({ spool, target }) => {
    const text = [
      spool.sourceId,
      spool.vendor,
      spool.material,
      spool.name,
      ...spool.colors.map((color) => `#${color}`),
      target,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Location updates for spools confirmed in place whose inventory says otherwise. Only records whose
 * service can store a location are included, and no other field is planned.
 */
export function planOrganizeLocations(
  results: readonly LoadResult[],
  state: OrganizeState,
): Map<SourceId, PlannedChange[]> {
  const edits = new Map<string, Partial<Record<ComparableField, FieldValue>>>();
  const cards = organizeCards(
    results.flatMap(({ spools }) => spools),
    state,
  );
  for (const { key, spool, target, status } of cards) {
    if (status !== "placed" || !target || target === (spool.location?.trim() ?? "")) continue;
    if (!isWritableSource(spool.source) || !SOURCE_FIELDS[spool.source].has("location")) continue;
    if (spool.unavailable?.includes("location")) continue;
    edits.set(key, { location: target });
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
