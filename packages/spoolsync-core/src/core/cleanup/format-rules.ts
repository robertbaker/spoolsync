import {
  isIsoDate,
  looksLikeScientific,
  normalizeBarcode,
  normalizeDate,
  normalizeHex,
} from "./numbers";
import { output, quote, step, text, warn } from "./rule-output";
import type { CleanupConfidence, CleanupRule } from "./types";

export const colorHex: CleanupRule = {
  id: "color-hex",
  label: "Color codes",
  description:
    "Writes colors as uppercase RRGGBB: removes #, expands 3-digit codes and drops an alpha channel (SpoolSync colors are opaque). Repeated colors are removed.",
  run({ draft }) {
    const out = output();
    const original = draft.colors;
    let list: unknown[];
    if (Array.isArray(original)) list = original;
    else if (typeof original === "string") list = original.split(/[\s,;]+/).filter(Boolean);
    else return out;
    if (list.some((item) => typeof item !== "string")) {
      warn(out, "colors", "A color entry is not text, so colors were left unchanged.");
      return out;
    }
    const colors: string[] = [];
    let changed = typeof original === "string";
    let confidence: CleanupConfidence = changed ? "review" : "safe";
    const reasons: string[] = [];
    for (const item of list as string[]) {
      const normalized = normalizeHex(item);
      if (!normalized) {
        warn(out, "colors", `Color ${quote(item)} is not a hex code.`);
        if (colors.includes(item)) changed = true;
        else colors.push(item);
        continue;
      }
      if (normalized.hex !== item) changed = true;
      if (normalized.droppedAlpha && normalized.droppedAlpha !== "FF") {
        confidence = "review";
        reasons.push(`Dropped transparency (${normalized.droppedAlpha}) from ${quote(item)}.`);
      }
      if (colors.includes(normalized.hex)) {
        changed = true;
        reasons.push(`Removed repeated color ${normalized.hex}.`);
      } else colors.push(normalized.hex);
    }
    if (changed)
      step(
        out,
        "colors",
        colors,
        confidence,
        reasons.length ? reasons.join(" ") : "Written as uppercase RRGGBB.",
      );
    return out;
  },
};

export const barcode: CleanupRule = {
  id: "barcode",
  label: "Barcodes",
  description:
    "Removes spaces, hyphens and dots inside numeric barcodes (EAN/UPC). Codes a spreadsheet turned into 4.00638E+12 are flagged.",
  run({ draft }) {
    const out = output();
    const value = text(draft.upc)?.trim();
    if (!value) return out;
    if (looksLikeScientific(value)) {
      warn(
        out,
        "upc",
        `Barcode ${quote(value)} looks damaged by a spreadsheet (scientific notation).`,
      );
      return out;
    }
    const digits = normalizeBarcode(value);
    if (digits && digits !== draft.upc)
      step(out, "upc", digits, "safe", "Removed spaces and punctuation from the barcode.");
    return out;
  },
};

export const date: CleanupRule = {
  id: "date",
  label: "Purchase dates",
  description:
    "Writes purchase dates as YYYY-MM-DD (2024/3/5, an ISO timestamp, or 25.03.2024 when the order is clear). Unclear dates and dates in the future are flagged.",
  run({ draft, today }) {
    const out = output();
    const original = text(draft.purchasedOn)?.trim();
    if (!original) return out;
    let value = original;
    if (!isIsoDate(original)) {
      const parsed = normalizeDate(original);
      if (!parsed) {
        warn(out, "purchasedOn", `Purchase date ${quote(original)} is not a clear date.`);
        return out;
      }
      value = parsed.date;
      step(
        out,
        "purchasedOn",
        value,
        /^\d{4}/.test(original) ? "safe" : "review",
        `Read ${quote(original)} as ${value}.`,
      );
    } else if (original !== draft.purchasedOn) {
      step(out, "purchasedOn", original, "safe", "Removed surrounding whitespace.");
    }
    if (today && value > today)
      warn(out, "purchasedOn", `Purchase date ${value} is in the future.`);
    return out;
  },
};
