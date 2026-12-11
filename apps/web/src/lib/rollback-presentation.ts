import {
  FIELD_LABELS,
  formatValue,
  type FieldValue,
  type PlannedUpdate,
} from "@spoolsync/core/core/compare";
import type { CommonSpool, ComparableField } from "@spoolsync/core/core/model";

import { h } from "~/scripts/dom";
import { spoolTitle } from "~/scripts/sync/spool-title";

export function rollbackSpoolTitle(spool: CommonSpool): string {
  return `${spoolTitle(spool)} · #${spool.sourceId}`;
}

function restoreValue(field: ComparableField, value: FieldValue): string {
  if (value === null || value === undefined) return "Unset";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return String(value);
  return formatValue(field, value);
}

export function describeRestoreField({
  field,
  from,
  to,
}: PlannedUpdate["changes"][number]): string {
  return `${FIELD_LABELS[field]} · ${restoreValue(field, from)} → ${restoreValue(field, to)}`;
}

export function rollbackConfirmationDetails(changes: readonly PlannedUpdate[]): HTMLElement {
  // Append each row directly so large batches do not hit the argument limit of a spread call.
  const list = h("ul");
  for (const change of changes) {
    const fields = h("ul");
    for (const item of change.changes) fields.append(h("li", {}, describeRestoreField(item)));
    list.append(h("li", {}, h("strong", {}, rollbackSpoolTitle(change.spool)), fields));
  }
  return h(
    "section",
    { class: "rollback-confirmation-details" },
    h("h3", {}, "Selected changes"),
    h("div", { role: "region", "aria-label": "Selected changes", tabindex: "0" }, list),
  );
}
