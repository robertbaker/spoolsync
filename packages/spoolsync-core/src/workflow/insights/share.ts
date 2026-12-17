/**
 * What a shared filament card or inventory summary contains, and how it travels in a link. Only the
 * fields listed here are ever shared: no ids, locations, notes, lot numbers, or raw source records.
 * Prices are included only when asked, already formatted in the sharer's currency.
 */

import { colorFamily } from "../../core/color";
import type { MatchDecisions } from "../../core/match";
import type { CommonSpool, LoadResult } from "../../core/model";
import { DEFAULT_LOW_STOCK, isRunningLow, type LowStockThreshold } from "../../core/stock";
import { z } from "../../zod";
import { remainingBy, uniqueSpools } from "./breakdown";

const MAX_TEXT = 60;
const MAX_ROWS = 7;
const MAX_SWATCHES = 24;
const MAX_TREND = 40;
/** Longer links than this are refused rather than decoded. */
export const MAX_SHARE_LENGTH = 6000;

const text = z.string().max(MAX_TEXT).nullable();
const grams = z.number().nonnegative().max(1e9).nullable();
const measure = z.number().nonnegative().max(10_000).nullable();
const count = z.number().int().nonnegative().max(1e7);
const hex = z.string().regex(/^[0-9A-F]{6}$/);
const temps = z.tuple([measure, measure]);
const share = z.object({
  label: z.string().max(MAX_TEXT),
  grams: z.number().nonnegative(),
  spools: count,
});

const filamentSchema = z.object({
  kind: z.literal("filament"),
  brand: text,
  material: text,
  name: text,
  finish: text,
  colors: z.array(hex).max(8),
  diameter: measure,
  density: measure,
  nozzle: temps,
  bed: temps,
  td: measure,
  remaining: grams,
  initial: grams,
  price: text,
});

const statsSchema = z.object({
  kind: z.literal("stats"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  spools: count,
  remaining: z.number().nonnegative(),
  unknownWeights: count,
  brands: count,
  materials: count,
  colors: count,
  runningLow: count,
  spend: text,
  detail: z
    .object({
      materials: z.array(share).max(MAX_ROWS),
      brands: z.array(share).max(MAX_ROWS),
      swatches: z.array(z.object({ hex, spools: count })).max(MAX_SWATCHES),
      /** Spools by fill level: 0–20%, 20–40%, … 80–100%. */
      fill: z.array(count).length(5),
      /** Total remaining grams at each recorded load, oldest first. */
      trend: z.array(z.number().nonnegative()).max(MAX_TREND),
    })
    .nullable(),
});

const shareSchema = z.discriminatedUnion("kind", [filamentSchema, statsSchema]);

export type FilamentShare = z.infer<typeof filamentSchema>;
export type InventoryShare = z.infer<typeof statsSchema>;
export type ShareData = FilamentShare | InventoryShare;

const clip = (value: string | null | undefined): string | null =>
  value
    ?.trim()
    .slice(0, MAX_TEXT)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .toWellFormed() || null;
const positive = (value: number | null, max: number): number | null =>
  value !== null && Number.isFinite(value) && value >= 0 ? Math.min(value, max) : null;
const validColors = (colors: readonly string[]): string[] =>
  colors.map((color) => color.toUpperCase()).filter((color) => hex.safeParse(color).success);

export function filamentShare(spool: CommonSpool, price: string | null = null): FilamentShare {
  const small = (value: number | null) => positive(value, 10_000);
  return {
    kind: "filament",
    brand: clip(spool.vendor),
    material: clip(spool.material),
    name: clip(spool.name),
    finish: clip(spool.finish),
    colors: validColors(spool.colors).slice(0, 8),
    diameter: small(spool.diameter),
    density: small(spool.density),
    nozzle: [small(spool.nozzleTempMin), small(spool.nozzleTempMax)],
    bed: [small(spool.bedTempMin), small(spool.bedTempMax)],
    td: small(spool.td),
    remaining: positive(spool.remainingWeight, 1e9),
    initial: positive(spool.initialWeight, 1e9),
    price: clip(price),
  };
}

export interface InventoryShareOptions {
  detailed: boolean;
  /** Brand names are left out when false; the brand count stays. */
  brands: boolean;
  /** Formats the total of the recorded prices; omit to leave spend out. */
  formatSpend?: ((total: number) => string) | undefined;
  rule?: LowStockThreshold;
  /** Total remaining grams at each recorded load, oldest first. */
  trend?: readonly number[];
  date: string;
}

/** Totals over the spools still in use, with a spool linked across services counted once. */
export function inventoryShare(
  results: readonly LoadResult[],
  decisions: MatchDecisions,
  options: InventoryShareOptions,
): InventoryShare {
  const active = results.map((result) => ({
    ...result,
    spools: result.spools.filter((spool) => !spool.archived),
  }));
  const spools = uniqueSpools(active, decisions);
  const brands = new Set<string>();
  const materials = new Set<string>();
  const families = new Set<string>();
  const swatches = new Map<string, number>();
  const fill = [0, 0, 0, 0, 0];
  let remaining = 0;
  let unknownWeights = 0;
  let runningLow = 0;
  let spend: number | null = null;
  for (const { spool, members } of spools) {
    const first = <T>(read: (member: CommonSpool) => T | null | undefined): T | undefined =>
      [spool, ...members].map(read).find((value) => value !== null && value !== undefined) ??
      undefined;
    const brand = first((member) => member.vendor?.trim() || null);
    const material = first((member) => member.material?.trim() || null);
    const colors = first((member) => {
      const palette = validColors(member.colors);
      return palette.length ? palette : null;
    });
    const price = first((member) => positive(member.price, 1e9));
    if (brand) brands.add(brand.toLowerCase());
    if (material) materials.add(material.toLowerCase());
    for (const color of new Set(colors)) {
      families.add(colorFamily(color));
      swatches.set(color, (swatches.get(color) ?? 0) + 1);
    }
    if (price !== undefined) spend = (spend ?? 0) + price;
    // A linked spool is low if any of its records says so, as the reorder list decides.
    if (members.some((member) => isRunningLow(member, options.rule ?? DEFAULT_LOW_STOCK)))
      runningLow++;
    if (spool.remainingWeight === null || !Number.isFinite(spool.remainingWeight)) unknownWeights++;
    else {
      // An over-used spool (negative remaining) is empty; it must not lower the total.
      const left = Math.max(0, spool.remainingWeight);
      remaining += left;
      if (
        spool.initialWeight !== null &&
        Number.isFinite(spool.initialWeight) &&
        spool.initialWeight > 0
      ) {
        const level = Math.floor((left / spool.initialWeight) * 5);
        fill[Math.max(0, Math.min(4, level))]!++;
      }
    }
  }
  const rows = (field: "material" | "vendor") =>
    remainingBy(field, active, decisions, MAX_ROWS - 1).rows.map((row) => ({
      label: clip(row.material) ?? "",
      grams: Math.max(0, row.grams),
      spools: row.spools,
    }));
  return {
    kind: "stats",
    date: options.date,
    spools: spools.length,
    remaining: Math.max(0, Math.round(remaining)),
    unknownWeights,
    brands: brands.size,
    materials: materials.size,
    colors: families.size,
    runningLow,
    spend: spend === null ? null : clip(options.formatSpend?.(spend)),
    detail: options.detailed
      ? {
          materials: rows("material"),
          brands: options.brands ? rows("vendor") : [],
          swatches: [...swatches]
            .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, MAX_SWATCHES)
            .map(([color, spoolCount]) => ({ hex: color, spools: spoolCount })),
          fill,
          trend: (options.trend ?? []).slice(-MAX_TREND).map((value) => Math.round(value)),
        }
      : null,
  };
}

/** Base64url JSON, meant for a URL fragment, which browsers do not send to the server. */
export function encodeShare(data: ShareData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** `null` for anything that is not a well-formed shared card, since links are untrusted input. */
export function decodeShare(encoded: string): ShareData | null {
  if (encoded.length > MAX_SHARE_LENGTH) return null;
  try {
    const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const json: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return shareSchema.safeParse(json).data ?? null;
  } catch {
    return null;
  }
}
