import type { SelectionDirection, SelectionStep } from "@spoolsync/core/workflow";

export function describeSelectionRestore(
  direction: SelectionDirection,
  step: SelectionStep,
  unit = "field",
): string {
  const count = step.keys.length;
  const action = `${step.include ? "selecting" : "deselecting"} ${count} ${unit}${count === 1 ? "" : "s"}`;
  return `${direction === "undo" ? "Undid" : "Redid"} ${action}.`;
}
