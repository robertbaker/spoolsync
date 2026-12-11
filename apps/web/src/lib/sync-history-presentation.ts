import { FIELD_LABELS, formatValue } from "@spoolsync/core/core/compare";
import { SOURCE_LABELS } from "@spoolsync/core/core/model";
import type { SyncHistoryChange } from "@spoolsync/core/workflow";

const matchLabels = {
  confirmed: "Confirmed match",
  separate: "Keep separate",
  undecided: "Undecided",
};
const editLabels = {
  remainingWeight: "Staged remaining weight",
  location: "Staged location",
  note: "Staged note",
  tag: "Staged tag",
};

export function describeSyncHistoryChange(change: SyncHistoryChange) {
  switch (change.kind) {
    case "match":
      return {
        label: "Match decision",
        from: matchLabels[change.from],
        to: matchLabels[change.to],
      };
    case "field": {
      const value = (item: typeof change.from) =>
        item === undefined ? "No saved choice" : formatValue(change.field, item);
      return { label: FIELD_LABELS[change.field], from: value(change.from), to: value(change.to) };
    }
    case "create":
      return {
        label: `Create in ${SOURCE_LABELS[change.source]}`,
        from: change.from ? "Selected" : "Unselected",
        to: change.to ? "Selected" : "Unselected",
      };
    case "edit": {
      const value = (item: typeof change.from) =>
        item === undefined
          ? "No staged value"
          : item === null
            ? "Clear value"
            : typeof item === "number"
              ? `${item} g`
              : item;
      return { label: editLabels[change.field], from: value(change.from), to: value(change.to) };
    }
  }
}
