import type { BulkEdit } from "@spoolsync/core/core/compare";
import { bulkEditFromInput, type BulkEditInput } from "@spoolsync/core/workflow";
import { t } from "@spoolsync/web-shared/i18n";

export type BulkEditFormValues = BulkEditInput;

export type BulkEditFormResult = { patch: BulkEdit } | { error: string };

/** The edit the form describes, or the reason it cannot be made, in the visitor's language. */
export function bulkEditFromForm(values: BulkEditFormValues): BulkEditFormResult {
  const result = bulkEditFromInput(values);
  if ("patch" in result) return result;
  const { code, ...params } = result.error;
  return { error: t(`sync.bulk.${code}`, params) };
}

/** Plain-English result line used for the status region and the toast. */
export function bulkEditResult(changed: number, selected: number): string {
  if (selected === 0) return t("sync.bulk.selectFirst");
  if (changed === 0) return t("sync.bulk.unchanged");
  return t("sync.bulk.added", { count: changed });
}
