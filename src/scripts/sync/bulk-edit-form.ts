import {
  BULK_EDIT_LIMITS,
  normalizeTag,
  sanitizeBulkEdit,
  type BulkEdit,
} from "@spoolsync/core/core/compare";

import { t } from "~/lib/i18n";

/** What the bulk-edit form holds: text boxes plus a "clear" box for the two replaceable fields. */
export interface BulkEditFormValues {
  location: string;
  clearLocation: boolean;
  note: string;
  clearNote: boolean;
  tag: string;
}

export type BulkEditFormResult = { patch: BulkEdit } | { error: string };

/**
 * Turns form values into an edit. A blank box means "leave it alone"; only the explicit clear box
 * writes an empty value. A box and its clear box together are ambiguous, so they are refused.
 */
export function bulkEditFromForm(values: BulkEditFormValues): BulkEditFormResult {
  const location = values.location.trim();
  const note = values.note.trim();
  const rawTag = values.tag.trim();
  if (location && values.clearLocation) return { error: t("sync.bulk.bothLocation") };
  if (note && values.clearNote) return { error: t("sync.bulk.bothNote") };
  if (location.length > BULK_EDIT_LIMITS.location)
    return { error: t("sync.bulk.limitLocation", { limit: BULK_EDIT_LIMITS.location }) };
  if (note.length > BULK_EDIT_LIMITS.note)
    return { error: t("sync.bulk.limitNote", { limit: BULK_EDIT_LIMITS.note }) };
  if (rawTag && !normalizeTag(rawTag)) return { error: t("sync.bulk.badTag") };
  if (rawTag.length > BULK_EDIT_LIMITS.tag)
    return { error: t("sync.bulk.limitTag", { limit: BULK_EDIT_LIMITS.tag }) };
  const patch = sanitizeBulkEdit({
    location: values.clearLocation ? null : location,
    note: values.clearNote ? null : note,
    tag: rawTag,
  });
  return patch ? { patch } : { error: t("sync.bulk.empty") };
}

/** Plain-English result line used for the status region and the toast. */
export function bulkEditResult(changed: number, selected: number): string {
  if (selected === 0) return t("sync.bulk.selectFirst");
  if (changed === 0) return t("sync.bulk.unchanged");
  return t("sync.bulk.added", { count: changed });
}
