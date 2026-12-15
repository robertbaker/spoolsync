/** Reading values the way people write them in spreadsheets and exports. */

/**
 * Reads a number the way people write it: `1,234.5`, `1.234,5`, `12,5`, `$20`, `850 g`, `20 €`.
 * Returns null for anything else, including `1e3` and text with digits mixed into words.
 */
export function parseLooseNumber(raw: string): number | null {
  let text = raw
    .trim()
    .replace(/^[^\d+\-.,]+/, "")
    .replace(/[^\d]+$/, "");
  if (!text || !/^[+-]?[\d.,\s'’]+$/.test(text)) return null;
  const sign = text.startsWith("-") ? -1 : 1;
  text = text.replace(/^[+-]/, "");
  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  let decimal: "." | "," | undefined;
  let grouping: "." | "," | undefined;
  if (lastDot >= 0 && lastComma >= 0) {
    decimal = lastDot > lastComma ? "." : ",";
    grouping = decimal === "." ? "," : ".";
    if (text.indexOf(decimal) !== text.lastIndexOf(decimal)) return null;
  } else if (lastComma >= 0) {
    const parts = text.split(",");
    const last = parts.at(-1)!;
    // "1,234" reads as a thousands group; "0,125" and "12,5" are decimals.
    const thousands =
      parts.length > 1 && last.length === 3 && parts[0] !== "0" && parts[0]!.length <= 3;
    if (parts.length > 2) grouping = ",";
    else if (thousands) grouping = ",";
    else decimal = ",";
  } else {
    const parts = text.split(".");
    if (parts.length > 2) grouping = ".";
    else if (parts.length === 2) decimal = ".";
  }

  const decimalAt = decimal ? text.lastIndexOf(decimal) : -1;
  const integerText = decimal ? text.slice(0, decimalAt) : text;
  const fractionText = decimal ? text.slice(decimalAt + 1) : "";
  if (decimal && ((!integerText && !fractionText) || (fractionText && !/^\d+$/.test(fractionText))))
    return null;

  const integerSource = integerText || (decimal ? "0" : "");
  const groupMarks = [...integerSource.matchAll(/[\s'’]|[.,]/g)].map(([mark]) => mark);
  const punctuationMarks = groupMarks.filter((mark) => mark === "." || mark === ",");
  const textMarks = groupMarks.filter((mark) => mark !== "." && mark !== ",");
  if (punctuationMarks.some((mark) => mark !== grouping)) return null;
  if (punctuationMarks.length && textMarks.length) return null;
  if (textMarks.some((mark) => mark !== textMarks[0])) return null;

  const separator = grouping ?? textMarks[0];
  const groups = separator ? integerSource.split(separator) : [integerSource];
  if (!groups.length || groups.some((part) => !/^\d+$/.test(part))) return null;
  if (groups.length > 1 && (groups[0]!.length > 3 || groups[0]!.startsWith("0"))) return null;
  if (groups.slice(1).some((part) => part.length !== 3)) return null;
  const normalized = `${groups.join("")}${decimal ? `.${fractionText}` : ""}`;
  const value = Number(normalized) * sign;
  return Number.isFinite(value) ? value : null;
}

/**
 * `RRGGBB` (upper case) from `#FF0000`, `ff0000`, `#f00`, `0xFF0000` or `#FF0000CC`; null
 * otherwise.
 */
export function parseHexColor(raw: string): string | null {
  const text = raw.trim().replace(/^#|^0x/i, "");
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text)) return text.slice(0, 6).toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(text))
    return [...text]
      .map((digit) => digit + digit)
      .join("")
      .toUpperCase();
  return null;
}

const TRUE_WORDS = new Set(["true", "yes", "y", "1", "x", "archived", "finished", "empty", "done"]);
const FALSE_WORDS = new Set(["false", "no", "n", "0", "active", "in use"]);

/** True, false, or null when the text is neither (a blank counts as false). */
export function parseFlag(raw: string): boolean | null {
  const text = raw.trim().toLowerCase();
  if (!text || FALSE_WORDS.has(text)) return false;
  return TRUE_WORDS.has(text) ? true : null;
}

/** Spoolman's CSV escape: text a spreadsheet would run as a formula gets a leading apostrophe. */
export function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
