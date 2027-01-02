import { normalizeHex } from "../cleanup/numbers";
import { scalar, text } from "./cell-values";
import { fieldKey, readPath, type ReferenceMapping } from "./mapping";

/**
 * Reads a color cell as hex. Words that happen to be valid hex digits ("Face", "Deaf") are not
 * colors, so a bare value must be 6 or 8 digits (or carry `#` or `0x`); only a column known to hold
 * hex may use the 3 and 4 digit shorthand.
 */
export function hexFromCell(value: string | number | null, strict: boolean): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const marked = /^(#|0x)/i.test(trimmed);
  const bare = trimmed.replace(/^(#|0x)/i, "");
  if (!/^[0-9a-f]+$/i.test(bare)) return null;
  if (!marked && strict && !/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(bare)) return null;
  return normalizeHex(trimmed)?.hex ?? null;
}

/** `rgb(255, 0, 0)` and `255,0,0` as hex. */
function hexFromRgb(value: string): string | null {
  const match =
    /^(?:rgba?\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/ ]\s*[\d.]+%?\s*)?\)?$/i.exec(
      value.trim(),
    );
  if (!match) return null;
  const channels = [match[1], match[2], match[3]].map(Number);
  if (channels.some((channel) => channel > 255)) return null;
  return channels
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function colorFromCell(value: string | number | null, strict: boolean): string | null {
  if (typeof value !== "string") return null;
  return hexFromCell(value, strict) ?? hexFromRgb(value);
}

export function readColors(record: unknown, mapping: ReferenceMapping) {
  // The color name is a name: a hex value in the same column is the color, not its name.
  let colorName: string | null = null;
  for (const path of mapping.fields.colorName ?? []) {
    const value = scalar(readPath(record, path));
    if (typeof value === "string" && !colorFromCell(value, true)) {
      colorName = text(value);
      break;
    }
  }

  let colorHexes: string[] = [];
  let colorHex: string | null = null;
  for (const path of mapping.fields.colorHex ?? []) {
    // Only a column named for hex may use the 3 digit shorthand; "color" might hold a word.
    const hexColumn = /hex|^rgb$|colou?rcode/.test(fieldKey(path));
    const found = colorFromCell(scalar(readPath(record, path)), !hexColumn);
    if (found) {
      colorHex = found;
      break;
    }
  }
  for (const path of mapping.fields.colorHexes ?? []) {
    const raw = readPath(record, path);
    const items = Array.isArray(raw)
      ? raw.map((item) => (typeof item === "string" ? item : ""))
      : typeof raw === "string"
        ? raw.split(/[\s,;|]+/)
        : [];
    const hexes = items
      .map((item) => colorFromCell(item.trim() || null, false))
      .filter((hex): hex is string => hex !== null);
    if (hexes.length) {
      colorHexes = hexes;
      break;
    }
  }
  if (colorHexes.length) colorHex = colorHexes[0]!;
  else if (colorHex) colorHexes = [colorHex];

  return { colorName, colorHex, colorHexes };
}
