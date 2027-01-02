import { formatMaterial, nameMentions, parseMaterial, sameMaterialLetters } from "./materials";
import { output, quote, step, text } from "./rule-output";
import { cleanInline, cleanMultiline, plainKey, recase } from "./text";
import type { CleanupRule } from "./types";
import { canonicalVendor } from "./vendors";

const TEXT_FIELDS = [
  "vendor",
  "material",
  "name",
  "upc",
  "location",
  "lotNr",
  "finish",
  "comment",
] as const;

export const whitespace: CleanupRule = {
  id: "whitespace",
  label: "Trim whitespace",
  description:
    "Removes leading and trailing spaces, repeated spaces, non-breaking spaces and invisible characters. Notes keep their line breaks.",
  run({ draft }) {
    const out = output();
    for (const field of TEXT_FIELDS) {
      const value = text(draft[field]);
      // An empty string is a value some services keep; only visible text is cleaned.
      if (value === null || value === "") continue;
      const cleaned = field === "comment" ? cleanMultiline(value) : cleanInline(value);
      if (cleaned === value) continue;
      if (cleaned === "") step(out, field, null, "review", "Only whitespace; treated as no value.");
      else
        step(out, field, cleaned, "safe", "Removed extra, non-breaking or invisible whitespace.");
    }
    return out;
  },
};

export const casing: CleanupRule = {
  id: "casing",
  label: "Fix capitalization",
  description:
    "Title-cases brand and color names written entirely in lowercase or capitals, keeping brand spellings (eSUN) and material words (PLA+, PETG-CF). Mixed-case text is left alone.",
  run({ draft }) {
    const out = output();
    for (const field of ["vendor", "name"] as const) {
      const value = text(draft[field]);
      if (!value) continue;
      const result = recase(value);
      if (!result) continue;
      step(
        out,
        field,
        result.text,
        result.uncertain ? "review" : "safe",
        result.uncertain
          ? "Capitalized; short capital words were kept in case they are acronyms."
          : "Capitalized like a name.",
      );
    }
    return out;
  },
};

export const vendorAlias: CleanupRule = {
  id: "vendor-alias",
  label: "Standard brand names",
  description:
    "Replaces known spellings of a brand (Prusament Inc, E-Sun, Bambulab) with one canonical name. Extend the table to teach it your own.",
  run({ draft, vendorIndex }) {
    const out = output();
    const value = text(draft.vendor);
    if (!value) return out;
    const canonical = canonicalVendor(value, vendorIndex);
    if (!canonical || canonical === value) return out;
    const cosmetic = plainKey(canonical) === plainKey(value);
    step(
      out,
      "vendor",
      canonical,
      cosmetic ? "safe" : "review",
      cosmetic
        ? `Spelled as ${canonical}.`
        : `${quote(value)} is a known spelling of ${canonical}.`,
    );
    return out;
  },
};

export const material: CleanupRule = {
  id: "material",
  label: "Standard material names",
  description:
    "Writes materials one way: PLA+, PETG-CF, ABS-GF, PA12, TPU 95A. Nylon and polyamide become PA. Unknown or blended materials are not touched.",
  run({ draft }) {
    const out = output();
    const value = text(draft.material);
    if (!value) return out;
    const parsed = parseMaterial(value);
    if (!parsed) return out;
    const canonical = formatMaterial(parsed, true);
    if (canonical === value) return out;
    const cosmetic = !parsed.synonym && sameMaterialLetters(canonical, value);
    step(
      out,
      "material",
      canonical,
      cosmetic ? "safe" : "review",
      cosmetic ? `Written as ${canonical}.` : `${quote(value)} is usually written ${canonical}.`,
    );
    return out;
  },
};

export const materialVariant: CleanupRule = {
  id: "material-variant",
  label: "Move finishes to the name",
  description:
    "Takes a finish such as Silk, Matte or Marble out of the material and puts it at the start of the name, so the material is only the plastic. Needs a name; nothing moves without one.",
  run({ draft }) {
    const out = output();
    const value = text(draft.material);
    const name = text(draft.name)?.trim();
    if (!value || !name) return out;
    const parsed = parseMaterial(value);
    if (!parsed?.variants.length) return out;
    const missing = parsed.variants.filter((variant) => !nameMentions(name, variant));
    const bundle = missing.length ? "material-variant" : undefined;
    step(
      out,
      "material",
      formatMaterial(parsed, false),
      "review",
      missing.length
        ? `Moves ${parsed.variants.join(" ")} from the material to the name.`
        : `${parsed.variants.join(" ")} is already in the name.`,
      bundle,
    );
    if (missing.length)
      step(
        out,
        "name",
        `${missing.join(" ")} ${name}`,
        "review",
        `Adds ${missing.join(" ")} from the material.`,
        bundle,
      );
    return out;
  },
};
