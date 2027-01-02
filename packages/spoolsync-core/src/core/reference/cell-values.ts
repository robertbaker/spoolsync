import { cleanInline } from "../cleanup/text";
import { readPath, type ReferenceKey, type ReferenceMapping } from "./mapping";

const MAX_TEXT = 200;

/** A scalar from a record, as text. Numbers are kept; objects, lists and booleans are not values. */
export function scalar(value: unknown): string | number | null {
  if (typeof value === "string") {
    const text = cleanInline(value);
    return text ? text.slice(0, MAX_TEXT * 5) : null;
  }
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** The first non-empty scalar among a key's paths. */
export function pick(
  record: unknown,
  mapping: ReferenceMapping,
  key: ReferenceKey,
): string | number | null {
  for (const path of mapping.fields[key] ?? []) {
    const value = scalar(readPath(record, path));
    if (value !== null) return value;
  }
  return null;
}

export const text = (value: string | number | null): string | null =>
  value === null ? null : cleanInline(String(value)).slice(0, MAX_TEXT) || null;
