/**
 * Undo and redo for the spools picked for a bulk health fix. Each step keeps the whole earlier
 * selection and the name of the action, so it can be reported when it is undone or redone.
 */
import { healthHistoryLimit } from "./health-batch";

export interface HealthSelectionStep {
  keys: ReadonlySet<string>;
  action: string;
}

export interface HealthSelection {
  selected: ReadonlySet<string>;
  undo: readonly HealthSelectionStep[];
  redo: readonly HealthSelectionStep[];
}

/** Records a new selection; the same selection again changes nothing. */
export function changeHealthSelection(
  state: HealthSelection,
  next: ReadonlySet<string>,
  action: string,
): HealthSelection {
  if (next.size === state.selected.size && next.isSubsetOf(state.selected)) return state;
  return {
    selected: next,
    undo: [...state.undo.slice(1 - healthHistoryLimit), { keys: state.selected, action }],
    redo: [],
  };
}

/** The selection one step back or forward, or `null` when there is nothing that way. */
export function restoreHealthSelection(
  state: HealthSelection,
  direction: "undo" | "redo",
): { state: HealthSelection; action: string } | null {
  const step = state[direction].at(-1);
  if (!step) return null;
  const current = { keys: state.selected, action: step.action };
  return {
    action: step.action,
    state: {
      selected: step.keys,
      undo: direction === "undo" ? state.undo.slice(0, -1) : [...state.undo, current],
      redo: direction === "redo" ? state.redo.slice(0, -1) : [...state.redo, current],
    },
  };
}
