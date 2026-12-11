import { read, session, write } from "~/lib/browser/storage/access";

const selectionKey = "spoolsync:rollback-selections";
const historyLimit = 30;
const savedPreviewLimit = 20;

interface SelectionStep {
  keys: string[];
  include: boolean;
}

export interface RollbackSelectionState {
  selected: ReadonlySet<string>;
  undo: readonly SelectionStep[];
  redo: readonly SelectionStep[];
}

export type SelectionDirection = "undo" | "redo";

export function newRollbackSelection(keys: Iterable<string>): RollbackSelectionState {
  return { selected: new Set(keys), undo: [], redo: [] };
}

function applyStep(selected: ReadonlySet<string>, step: SelectionStep, include: boolean) {
  const keys = new Set(step.keys);
  return include ? selected.union(keys) : selected.difference(keys);
}

export function changeRollbackSelection(
  state: RollbackSelectionState,
  keys: readonly string[],
  include: boolean,
): RollbackSelectionState {
  const changed = keys.filter((key) => state.selected.has(key) !== include);
  if (!changed.length) return state;
  const step = { keys: changed, include };
  return {
    selected: applyStep(state.selected, step, include),
    undo: [...state.undo.slice(1 - historyLimit), step],
    redo: [],
  };
}

export function restoreRollbackSelection(
  state: RollbackSelectionState,
  direction: SelectionDirection,
) {
  const step = state[direction].at(-1);
  if (!step) return null;
  const include = direction === "undo" ? !step.include : step.include;
  const next: RollbackSelectionState = {
    selected: applyStep(state.selected, step, include),
    undo: direction === "undo" ? state.undo.slice(0, -1) : [...state.undo, step],
    redo: direction === "redo" ? state.redo.slice(0, -1) : [...state.redo, step],
  };
  const count = step.keys.length;
  const action = `${step.include ? "selecting" : "deselecting"} ${count} ${count === 1 ? "field" : "fields"}`;
  return { state: next, message: `${direction === "undo" ? "Undid" : "Redid"} ${action}.` };
}

type StoredSelection = Omit<RollbackSelectionState, "selected"> & { selected: string[] };

function isKeys(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((key) => typeof key === "string");
}

function isSteps(value: unknown): value is SelectionStep[] {
  return (
    Array.isArray(value) &&
    value.length <= historyLimit &&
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

function readSelections(): [string, StoredSelection][] {
  try {
    const stored: unknown = JSON.parse(read(session, selectionKey) ?? "[]");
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

export function readRollbackSelection(id: string): RollbackSelectionState | undefined {
  const entry = readSelections().find(([key]) => key === id)?.[1];
  return entry ? { ...entry, selected: new Set(entry.selected) } : undefined;
}

export function saveRollbackSelection(
  id: string,
  state: RollbackSelectionState,
): "history" | "selection" | "unavailable" {
  const previous = readSelections()
    .filter(([key]) => key !== id)
    .slice(0, savedPreviewLimit - 1);
  const selected = [...state.selected];
  const entry = [id, { ...state, selected }];
  if (write(session, selectionKey, JSON.stringify([entry, ...previous]))) return "history";
  // Keep the latest choices even when a large undo stack cannot fit.
  if (write(session, selectionKey, JSON.stringify([[id, selected], ...previous]))) {
    return "selection";
  }
  return "unavailable";
}
