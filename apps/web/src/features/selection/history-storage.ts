import {
  selectionHistoryLimit,
  type SelectionHistory,
  type SelectionStep,
} from "@spoolsync/core/workflow";
import { read, session, write } from "@spoolsync/web-shared/browser/storage-access";

const savedPreviewLimit = 20;

type StoredSelection = Omit<SelectionHistory, "selected"> & { selected: string[] };

function isKeys(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((key) => typeof key === "string");
}

function isSteps(value: unknown): value is SelectionStep[] {
  return (
    Array.isArray(value) &&
    value.length <= selectionHistoryLimit &&
    value.every(
      (step: unknown) =>
        step !== null &&
        typeof step === "object" &&
        "keys" in step &&
        isKeys(step.keys) &&
        "include" in step &&
        typeof step.include === "boolean",
    )
  );
}

export function createSelectionHistoryStore(storageKey: string) {
  function readSelections(): [string, StoredSelection][] {
    try {
      const stored: unknown = JSON.parse(read(session, storageKey) ?? "[]");
      if (!Array.isArray(stored)) return [];
      return stored
        .flatMap((entry): [string, StoredSelection][] => {
          if (!Array.isArray(entry) || typeof entry[0] !== "string") return [];
          const [id, value]: [string, unknown] = [entry[0], entry[1]];
          if (isKeys(value)) return [[id, { selected: value, undo: [], redo: [] }]];
          if (
            !value ||
            typeof value !== "object" ||
            !("selected" in value) ||
            !isKeys(value.selected)
          )
            return [];
          if ("undo" in value && isSteps(value.undo) && "redo" in value && isSteps(value.redo)) {
            return [[id, { selected: value.selected, undo: value.undo, redo: value.redo }]];
          }
          return [[id, { selected: value.selected, undo: [], redo: [] }]];
        })
        .slice(0, savedPreviewLimit);
    } catch {
      return [];
    }
  }

  function load(id: string): SelectionHistory | undefined {
    const entry = readSelections().find(([key]) => key === id)?.[1];
    return entry ? { ...entry, selected: new Set(entry.selected) } : undefined;
  }

  function save(id: string, state: SelectionHistory): "history" | "selection" | "unavailable" {
    const previous = readSelections()
      .filter(([key]) => key !== id)
      .slice(0, savedPreviewLimit - 1);
    const selected = [...state.selected];
    const entry = [id, { ...state, selected }];
    if (write(session, storageKey, JSON.stringify([entry, ...previous]))) return "history";
    // Keep the latest choices even when a large undo stack cannot fit.
    if (write(session, storageKey, JSON.stringify([[id, selected], ...previous]))) {
      return "selection";
    }
    return "unavailable";
  }

  return { load, save, clear: () => write(session, storageKey, null) };
}
