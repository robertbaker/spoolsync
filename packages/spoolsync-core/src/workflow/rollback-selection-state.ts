export const rollbackSelectionHistoryLimit = 30;

export interface SelectionStep {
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
    undo: [...state.undo.slice(1 - rollbackSelectionHistoryLimit), step],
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
  return { state: next, step };
}
