import { formatValue } from "@spoolsync/core/core/compare";
import { SOURCE_LABELS } from "@spoolsync/core/core/model";
import type { SyncHistoryChange } from "@spoolsync/core/workflow";

import { fieldLabel, tr } from "../../i18n";

const matchLabel = (decision: "confirmed" | "separate" | "undecided") =>
  tr(`app.hist.match.${decision}`);
const editLabel = (field: "remainingWeight" | "location" | "note" | "tag") =>
  tr(`app.hist.edit.${field}`);

export function describeSyncHistoryChange(change: SyncHistoryChange) {
  switch (change.kind) {
    case "match":
      return {
        label: tr("app.hist.matchDecision"),
        from: matchLabel(change.from),
        to: matchLabel(change.to),
      };
    case "field": {
      const value = (item: typeof change.from) =>
        item === undefined ? tr("app.hist.noChoice") : formatValue(change.field, item);
      return { label: fieldLabel(change.field), from: value(change.from), to: value(change.to) };
    }
    case "create":
      return {
        label: tr("app.hist.createIn", { service: SOURCE_LABELS[change.source] }),
        from: change.from ? tr("app.hist.selected") : tr("app.hist.unselected"),
        to: change.to ? tr("app.hist.selected") : tr("app.hist.unselected"),
      };
    case "edit": {
      const value = (item: typeof change.from) =>
        item === undefined
          ? tr("app.hist.noStaged")
          : item === null
            ? tr("app.hist.clearValue")
            : typeof item === "number"
              ? `${item} g`
              : item;
      return { label: editLabel(change.field), from: value(change.from), to: value(change.to) };
    }
  }
}
