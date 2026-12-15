import {
  BULK_EDIT_LIMITS,
  normalizeTag,
  sanitizeBulkEdit,
  type BulkEdit,
} from "../../core/compare";

/** What a person typed for a bulk edit: text boxes plus a "clear" flag for the replaceable fields. */
export interface BulkEditInput {
  location: string;
  clearLocation: boolean;
  note: string;
  clearNote: boolean;
  tag: string;
}

/** Why the input cannot become an edit; the interface words it. */
export type BulkEditInputError =
  | { code: "bothLocation" | "bothNote" | "badTag" | "empty" }
  | { code: "limitLocation" | "limitNote" | "limitTag"; limit: number };

export type BulkEditInputResult = { patch: BulkEdit } | { error: BulkEditInputError };

/**
 * Turns typed values into an edit. A blank box means "leave it alone"; only the explicit clear flag
 * writes an empty value. A box and its clear flag together are ambiguous, so they are refused.
 */
export function bulkEditFromInput(input: BulkEditInput): BulkEditInputResult {
  const location = input.location.trim();
  const note = input.note.trim();
  const tag = input.tag.trim();
  const refuse = (error: BulkEditInputError) => ({ error });
  if (location && input.clearLocation) return refuse({ code: "bothLocation" });
  if (note && input.clearNote) return refuse({ code: "bothNote" });
  if (location.length > BULK_EDIT_LIMITS.location)
    return refuse({ code: "limitLocation", limit: BULK_EDIT_LIMITS.location });
  if (note.length > BULK_EDIT_LIMITS.note)
    return refuse({ code: "limitNote", limit: BULK_EDIT_LIMITS.note });
  if (tag && !normalizeTag(tag)) return refuse({ code: "badTag" });
  if (tag.length > BULK_EDIT_LIMITS.tag)
    return refuse({ code: "limitTag", limit: BULK_EDIT_LIMITS.tag });
  const patch = sanitizeBulkEdit({
    location: input.clearLocation ? null : location,
    note: input.clearNote ? null : note,
    tag,
  });
  return patch ? { patch } : refuse({ code: "empty" });
}
