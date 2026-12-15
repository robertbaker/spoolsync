import { formatValue, type FieldValue, type PlannedUpdate } from "@spoolsync/core/core/compare";
import type { CommonSpool, ComparableField } from "@spoolsync/core/core/model";
import type { RollbackOutcome } from "@spoolsync/core/workflow";
import { h } from "@spoolsync/web-shared/browser/dom-elements";

import { fieldLabel, tr } from "../../i18n";
import { spoolTitle } from "../inventory/spool-title";
import { formatHistoryTime } from "./history-storage";
import type { RollbackAttempt } from "./rollback-report-storage";

export function rollbackOutcomeLabel(status: RollbackOutcome["status"]): string {
  return tr(`app.rb.status.${status}`);
}

export function rollbackSpoolTitle(spool: CommonSpool): string {
  return `${spoolTitle(spool)} · #${spool.sourceId}`;
}

export function describeRollbackAttempt(attempt: RollbackAttempt, number: number): string {
  const kind = tr(
    attempt.kind === "retry"
      ? "app.rb.kind.retry"
      : attempt.kind === "earlier"
        ? "app.rb.kind.earlier"
        : "app.rb.kind.rollback",
  );
  return tr("app.rb.attempt", { number, kind, time: formatHistoryTime(attempt.at) });
}

function restoreValue(field: ComparableField, value: FieldValue): string {
  if (value === null || value === undefined) return tr("app.rb.unset");
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return String(value);
  return formatValue(field, value);
}

export function describeRestoreField({
  field,
  from,
  to,
}: PlannedUpdate["changes"][number]): string {
  return `${fieldLabel(field)} · ${restoreValue(field, from)} → ${restoreValue(field, to)}`;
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
    h("h3", {}, tr("app.rb.selectedChanges")),
    h("div", { role: "region", "aria-label": tr("app.rb.selectedChanges"), tabindex: "0" }, list),
  );
}
