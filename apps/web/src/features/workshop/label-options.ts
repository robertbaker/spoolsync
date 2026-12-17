import type { MatchDecisions } from "@spoolsync/core/core/match";
import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
import type { LowStockThreshold } from "@spoolsync/core/core/stock";
import { uniqueSpools } from "@spoolsync/core/workflow";
import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";

import { DEFAULT_LABEL_PRESET, labelPreset, selectLabelSpools } from "./labels";

/** Shared with the Astro Load page's label dialog, so a remembered size carries over. */
export const LABEL_OPTIONS_KEY = "spoolsync:label-options";

/** The Workshop has no filtered table, so "chosen" labels only the spool picked on the page. */
export type WorkshopLabelSelection = "all" | "low" | "chosen";

/** In the order they are offered; each one's words are `app.labels.sel.<id>`. */
export const WORKSHOP_LABEL_SELECTIONS: readonly WorkshopLabelSelection[] = [
  "all",
  "low",
  "chosen",
];

export interface LabelOptions {
  preset: string;
  selection: WorkshopLabelSelection;
  /** Make one label per physical spool when records are linked across services. */
  oncePerSpool: boolean;
}

export const DEFAULT_LABEL_OPTIONS: LabelOptions = {
  preset: DEFAULT_LABEL_PRESET,
  selection: "all",
  oncePerSpool: true,
};

export function sanitizeLabelOptions(raw: unknown): LabelOptions {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof LabelOptions, unknown>
  >;
  return {
    preset: labelPreset(typeof saved.preset === "string" ? saved.preset : null).id,
    selection: WORKSHOP_LABEL_SELECTIONS.some((choice) => choice === saved.selection)
      ? (saved.selection as WorkshopLabelSelection)
      : DEFAULT_LABEL_OPTIONS.selection,
    oncePerSpool: saved.oncePerSpool !== false,
  };
}

export function readLabelOptions(): LabelOptions {
  try {
    return sanitizeLabelOptions(JSON.parse(read(local, LABEL_OPTIONS_KEY) ?? "{}"));
  } catch {
    return { ...DEFAULT_LABEL_OPTIONS };
  }
}

/**
 * Saves only the changed fields, so choices this page cannot show (the Load page's "filtered")
 * survive.
 */
export function patchLabelOptions(patch: Partial<LabelOptions>): boolean {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(read(local, LABEL_OPTIONS_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      stored = parsed as Record<string, unknown>;
  } catch {
    // An unreadable value is replaced.
  }
  return write(local, LABEL_OPTIONS_KEY, JSON.stringify({ ...stored, ...patch }));
}

export function saveLabelOptions(options: LabelOptions): boolean {
  return write(local, LABEL_OPTIONS_KEY, JSON.stringify(sanitizeLabelOptions(options)));
}

/** The spools to label, in loaded order, once per physical spool when asked. */
export function workshopLabelSpools(
  inventories: readonly LoadResult[],
  options: LabelOptions,
  context: { chosen: CommonSpool | null; rule: LowStockThreshold; decisions: MatchDecisions },
): CommonSpool[] {
  const all = inventories.flatMap((inventory) => inventory.spools);
  if (options.selection === "chosen") return context.chosen ? [context.chosen] : [];
  return selectLabelSpools(all, {
    mode: options.selection,
    visible: all,
    rule: context.rule,
    ...(options.oncePerSpool ? { linked: uniqueSpools(inventories, context.decisions) } : {}),
  });
}
