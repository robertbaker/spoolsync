import { newSelectionHistory } from "@spoolsync/core/workflow";

import { createSelectionHistoryStore } from "../selection/history-storage";

const store = createSelectionHistoryStore("spoolsync:apply-selections");

export function applySelectionId(scope: string, health: boolean): string {
  return JSON.stringify([scope, health ? "health" : "sync"]);
}

export function readApplySelection(id: string, legacyExcluded: ReadonlySet<string>) {
  return store.load(id) ?? newSelectionHistory(legacyExcluded);
}

export const saveApplySelection = store.save;
export const clearApplySelections = store.clear;
