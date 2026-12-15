export const selectionHistoryLimit = 30;

export interface SelectionStep {
  keys: string[];
  include: boolean;
}

export interface SelectionHistory {
  selected: ReadonlySet<string>;
  undo: readonly SelectionStep[];
  redo: readonly SelectionStep[];
}

export type SelectionDirection = "undo" | "redo";

export function newSelectionHistory(keys: Iterable<string>): SelectionHistory {
  return { selected: new Set(keys), undo: [], redo: [] };
}

function applyStep(selected: ReadonlySet<string>, step: SelectionStep, include: boolean) {
  const keys = new Set(step.keys);
  return include ? selected.union(keys) : selected.difference(keys);
}

export function changeSelectionHistory(
  state: SelectionHistory,
  keys: readonly string[],
  include: boolean,
): SelectionHistory {
  const changed = keys.filter((key) => state.selected.has(key) !== include);
  if (!changed.length) return state;
  const step = { keys: changed, include };
  return {
    selected: applyStep(state.selected, step, include),
    undo: [...state.undo.slice(1 - selectionHistoryLimit), step],
    redo: [],
  };
}

export function restoreSelectionHistory(state: SelectionHistory, direction: SelectionDirection) {
  const step = state[direction].at(-1);
  if (!step) return null;
  const include = direction === "undo" ? !step.include : step.include;
  const next: SelectionHistory = {
    selected: applyStep(state.selected, step, include),
    undo: direction === "undo" ? state.undo.slice(0, -1) : [...state.undo, step],
    redo: direction === "redo" ? state.redo.slice(0, -1) : [...state.redo, step],
  };
  return { state: next, step };
}

/** Keeps history for current plan parts, even if the plan grew or removed other parts. */
export function restrictSelectionHistory(
  state: SelectionHistory,
  keys: ReadonlySet<string>,
): SelectionHistory {
  const restrict = (steps: readonly SelectionStep[]) =>
    steps.flatMap((step) => {
      const kept = step.keys.filter((key) => keys.has(key));
      return kept.length ? [kept.length === step.keys.length ? step : { ...step, keys: kept }] : [];
    });
  return {
    selected: state.selected.intersection(keys),
    undo: restrict(state.undo),
    redo: restrict(state.redo),
  };
}
