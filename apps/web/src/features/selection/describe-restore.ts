import type { SelectionDirection, SelectionStep } from "@spoolsync/core/workflow";

import { tr } from "../../i18n";

export function describeSelectionRestore(
  direction: SelectionDirection,
  step: SelectionStep,
  unit: "field" | "change" = "field",
): string {
  const action = tr(`app.sel.${step.include ? "select" : "deselect"}.${unit}`, {
    count: step.keys.length,
  });
  return tr(direction === "undo" ? "app.rev.undid" : "app.rev.redid", { action });
}
