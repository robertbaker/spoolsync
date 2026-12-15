import type { BulkEdit, GroupResolution } from "../../core/compare";
import type { MatchDecisions } from "../../core/match";
import type { LoadResult } from "../../core/model";

export const syncHistoryLimit = 50;

export function freezeResolution(resolution: GroupResolution): void {
  if (Object.isFrozen(resolution)) return;
  Object.freeze(resolution.values);
  Object.freeze(resolution.createIn);
  Object.freeze(resolution);
}

/** A point in the history: the plan's choices and the answers given to possible matches. */
export interface SyncHistoryEntry {
  label: string;
  resolutions: Map<string, GroupResolution>;
  decisions: MatchDecisions;
  excluded: Set<string>;
  bulkEdits: Map<string, BulkEdit>;
}

export interface SyncHistory {
  undo: SyncHistoryEntry[];
  redo: SyncHistoryEntry[];
}

export type HistorySave = "history" | "limited" | "unavailable";

export interface SyncPersistence {
  saveResolutions(resolutions: ReadonlyMap<string, GroupResolution>): void;
  saveMatchDecisions(decisions: MatchDecisions): void;
  saveBulkEdits?(edits: ReadonlyMap<string, BulkEdit>): void;
  history?: {
    scope(inventories: Iterable<LoadResult>): string;
    load(scope: string): SyncHistory | undefined;
    save(scope: string, history: SyncHistory): HistorySave;
  };
}
