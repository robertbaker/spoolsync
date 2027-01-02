import { colorFamily, hexToLab, type ColorFamily } from "../../core/color";
import type { ArrangeGrouping, ArrangeSortKey } from "./arrange-config";
import type { OrganizeCard } from "./organize";

const COLOR_ORDER: readonly ColorFamily[] = [
  "Red",
  "Orange",
  "Yellow",
  "Green",
  "Teal",
  "Blue",
  "Purple",
  "Pink",
  "Brown",
  "Black",
  "Gray",
  "White",
];

export const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Standard grade/speed modifiers that belong to the same base material shelf (e.g. PLA, PLA+, PLA
 * Pro).
 */
const STANDARD_MODIFIERS = new Set([
  "PLUS",
  "PRO",
  "HF",
  "HS",
  "HIGH",
  "SPEED",
  "RAPID",
  "FAST",
  "BASIC",
  "STANDARD",
  "REGULAR",
  "TOUGH",
  "MAX",
  "META",
  "2.0",
  "V2",
  "3D",
  "ECO",
]);

const BASE_POLYMERS = new Set([
  "PLA",
  "PETG",
  "ABS",
  "ASA",
  "TPU",
  "TPE",
  "PA",
  "PA6",
  "PA12",
  "NYLON",
  "PC",
  "PVA",
  "BVOH",
  "HIPS",
  "PP",
  "PET",
]);

function splitMaterialTokens(material: string | null | undefined): string[] {
  return (material ?? "")
    .trim()
    .toUpperCase()
    .replaceAll("+", " ")
    .split(/[\s\-_/]+/)
    .filter(Boolean);
}

export const basePolymer = (material: string | null | undefined): string =>
  splitMaterialTokens(material).find((token) => BASE_POLYMERS.has(token)) ??
  /^[A-Z]+/.exec(material?.trim().toUpperCase() ?? "")?.[0] ??
  "";

/**
 * Normalizes a material into its shelf family: `PLA`, `PLA+`, `PLA Plus`, and `PLA Pro` all group
 * as `PLA`, while specialty finishes (`Matte`, `Silk`, `Glitter`, `Glow`, `Water`, etc.) stay
 * distinct (e.g. `PLA MATTE`, `PLA SILK`).
 */
export const family = ({ spool }: OrganizeCard): string => {
  const tokens = splitMaterialTokens(spool.material);
  if (tokens.length === 0) return "";
  const baseIndex = tokens.findIndex((token) => BASE_POLYMERS.has(token));
  const base = baseIndex >= 0 ? tokens[baseIndex]! : tokens[0]!;
  const modifiers = tokens
    .filter(
      (token, index) =>
        index !== (baseIndex >= 0 ? baseIndex : 0) && !STANDARD_MODIFIERS.has(token),
    )
    .toSorted((a, b) => collator.compare(a, b));
  return modifiers.length ? `${base} ${modifiers.join(" ")}` : base;
};

function colorRank({ spool }: OrganizeCard): number {
  const hex = spool.colors[0];
  const rank = hex ? COLOR_ORDER.indexOf(colorFamily(hex)) : -1;
  return rank < 0 ? COLOR_ORDER.length : rank;
}

/** Perceptual lightness/hue key within a color family (brighter/lighter first, then hue). */
function perceptualRank({ spool }: OrganizeCard): number {
  const hex = spool.colors[0];
  if (!hex) return 0;
  const [L, a, b] = hexToLab(hex);
  const hue = Math.atan2(b, a);
  return Math.round((100 - L) * 1000) + Math.round(((hue + Math.PI) / (2 * Math.PI)) * 999);
}

function compareColor(a: OrganizeCard, b: OrganizeCard): number {
  return colorRank(a) - colorRank(b) || perceptualRank(a) - perceptualRank(b);
}

function compareWeight(a: OrganizeCard, b: OrganizeCard, descending = false): number {
  const wa = a.spool.remainingWeight;
  const wb = b.spool.remainingWeight;
  if (wa == null && wb == null) return 0;
  if (wa == null) return 1;
  if (wb == null) return -1;
  return descending ? wb - wa : wa - wb;
}

export function groupValue(card: OrganizeCard, grouping: ArrangeGrouping): string {
  switch (grouping) {
    case "material-finish":
      return family(card);
    case "base-material":
      return basePolymer(card.spool.material);
    case "exact-material":
      return card.spool.material?.trim().toUpperCase() ?? "";
    case "brand":
      return card.spool.vendor?.trim().toUpperCase() ?? "";
    case "none":
      return "";
  }
}

function compareByKey(
  a: OrganizeCard,
  b: OrganizeCard,
  key: ArrangeSortKey,
  counts: Map<string, number>,
): number {
  switch (key) {
    case "material-popular":
      return (
        (counts.get(family(b)) ?? 0) - (counts.get(family(a)) ?? 0) ||
        collator.compare(family(a), family(b))
      );
    case "material-az":
      return collator.compare(family(a), family(b));
    case "color":
      return compareColor(a, b);
    case "brand":
      return collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "");
    case "weight-asc":
      return compareWeight(a, b, false);
    case "weight-desc":
      return compareWeight(a, b, true);
  }
}

export function makeComparator(
  sortBy: readonly ArrangeSortKey[],
  counts: Map<string, number>,
): (a: OrganizeCard, b: OrganizeCard) => number {
  return (a, b) => {
    for (const key of sortBy) {
      const diff = compareByKey(a, b, key, counts);
      if (diff !== 0) return diff;
    }
    return (
      collator.compare(family(a), family(b)) ||
      compareColor(a, b) ||
      collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
      collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "") ||
      collator.compare(a.key, b.key)
    );
  };
}
