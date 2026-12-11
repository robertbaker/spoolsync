import type { MatchDecisions } from "@spoolsync/core/core/match";
import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
import type { LowStockThreshold } from "@spoolsync/core/core/stock";
import { uniqueSpools } from "@spoolsync/core/workflow";

import { local, read, write } from "~/lib/browser/storage/access";
import { DEFAULT_LABEL_PRESET, labelPreset, selectLabelSpools } from "~/lib/labels/labels";

/** Shared with the Astro Load page's label dialog, so a remembered size carries over. */
export const LABEL_OPTIONS_KEY = "spoolsync:label-options";

/** The Workshop has no filtered table, so "chosen" labels only the spool picked on the page. */
export type WorkshopLabelSelection = "all" | "low" | "chosen";

export const WORKSHOP_LABEL_SELECTIONS: ReadonlyArray<{
  id: WorkshopLabelSelection;
  label: string;
}> = [
  { id: "all", label: "All loaded spools" },
  { id: "low", label: "Running low" },
  { id: "chosen", label: "Chosen spool only" },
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
    selection: WORKSHOP_LABEL_SELECTIONS.some((choice) => choice.id === saved.selection)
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
