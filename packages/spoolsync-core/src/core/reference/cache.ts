import { normalizeBarcode, normalizeHex } from "../cleanup/numbers";
import { contentId } from "./content-id";
import { isProviderId } from "./providers";
import {
  BED_RANGE,
  DENSITY_RANGE,
  DIAMETER_RANGE,
  DRYING_HOURS_RANGE,
  DRYING_TEMP_RANGE,
  EMPTY_SPOOL_RANGE,
  inRange,
  NOZZLE_RANGE,
  PRICE_RANGE,
  WEIGHT_RANGE,
  type Range,
} from "./ranges";
import type { ReferenceBuyLink, ReferenceFilament } from "./types";

export const DEFAULT_TTL_HOURS = 24;
export const MAX_TTL_HOURS = 24 * 30;
/** Catalogs beyond this are not cached, so a runaway response cannot fill the browser's storage. */
export const MAX_CACHED_FILAMENTS = 60_000;

/**
 * What is known about a kept catalog without its records. The records are large (the Open Filament
 * Database alone is about 24,000), so the browser keeps them apart from this small description.
 */
export interface ReferenceCacheMeta {
  providerId: string;
  /** Identifies the endpoint and mapping the data came from; a changed setting misses the cache. */
  key: string;
  /** Milliseconds since the epoch of the last time the data was fetched or confirmed current. */
  fetchedAt: number;
  /** When these records were obtained, before later freshness confirmations. */
  catalogAt?: number;
  /** Matches the record body in browser storage. */
  catalogId?: string;
  ttlMs: number;
  attribution: string;
  license: string | null;
  /** The service's freshness token when the data was taken, or `null` when it gave none. */
  sourceToken: string | null;
  /** Where the data came from: the live service or the snapshot built into the site. */
  via: "fetch" | "snapshot";
  count: number;
}

/** A catalog kept for a while so the next visit does not fetch it again. */
export interface ReferenceCacheEntry extends Omit<
  ReferenceCacheMeta,
  "count" | "via" | "sourceToken"
> {
  via?: ReferenceCacheMeta["via"];
  sourceToken?: string | null;
  filaments: ReferenceFilament[];
}

export function cacheKey(parts: {
  urlTemplate: string;
  mapping: unknown;
  pagination: unknown;
}): string {
  return contentId([
    parts.urlTemplate,
    JSON.stringify(parts.mapping),
    JSON.stringify(parts.pagination),
  ]);
}

export function ttlMs(hours: number): number {
  const clean = Number.isFinite(hours)
    ? Math.min(MAX_TTL_HOURS, Math.max(0, hours))
    : DEFAULT_TTL_HOURS;
  return Math.round(clean * 3_600_000);
}

/** Fresh while the age is under the TTL (and not from the future, which means a bad clock). */
export function isFresh(
  entry: Pick<ReferenceCacheEntry, "fetchedAt" | "ttlMs">,
  now: number,
): boolean {
  const age = now - entry.fetchedAt;
  return age >= 0 && age < entry.ttlMs;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const str = (value: unknown, max = 300): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** A stored number within the limits a freshly read record has to meet. */
const ranged = (value: unknown, range: Range): number | null => {
  const parsed = num(value);
  return parsed !== null && inRange(parsed, range) ? parsed : null;
};

function httpsUrl(value: unknown): string | null {
  const text = str(value, 2000);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Shop links, re-validated: `https:` only, short text, a few per record. */
export function sanitizeBuyLinks(raw: unknown): ReferenceBuyLink[] {
  if (!Array.isArray(raw)) return [];
  const links: ReferenceBuyLink[] = [];
  for (const item of raw) {
    if (!isObject(item)) continue;
    const store = str(item["store"], 80);
    const url = httpsUrl(item["url"]);
    if (!store || !url) continue;
    const shipsTo = Array.isArray(item["shipsTo"])
      ? item["shipsTo"]
          .filter((code): code is string => typeof code === "string" && /^[A-Za-z]{2}$/.test(code))
          .map((code) => code.toUpperCase())
          .slice(0, 250)
      : [];
    links.push({ store, url, shipsTo });
    if (links.length >= 5) break;
  }
  return links;
}

/** Re-validates a stored record; anything that does not fit is dropped rather than trusted. */
export function sanitizeFilament(raw: unknown): ReferenceFilament | null {
  if (!isObject(raw)) return null;
  const id = str(raw["id"]);
  const providerId = str(raw["providerId"], 60);
  if (!id || !providerId) return null;
  const hexes = Array.isArray(raw["colorHexes"])
    ? raw["colorHexes"]
        .map((hex) => (typeof hex === "string" ? (normalizeHex(hex)?.hex ?? null) : null))
        .filter((hex): hex is string => hex !== null)
        .slice(0, 8)
    : [];
  const colorHex =
    typeof raw["colorHex"] === "string" ? (normalizeHex(raw["colorHex"])?.hex ?? null) : null;
  const colorHexes = hexes.length ? hexes : colorHex ? [colorHex] : [];
  const barcode = typeof raw["barcode"] === "string" ? normalizeBarcode(raw["barcode"]) : null;
  const vendor = str(raw["vendor"]);
  if (!vendor && !barcode) return null;
  return {
    id,
    providerId,
    providerLabel: str(raw["providerLabel"], 80) ?? providerId,
    vendor,
    name: str(raw["name"]),
    material: str(raw["material"], 60),
    colorName: str(raw["colorName"]),
    colorHex: colorHexes[0] ?? null,
    colorHexes,
    diameter: ranged(raw["diameter"], DIAMETER_RANGE),
    density: ranged(raw["density"], DENSITY_RANGE),
    nozzleTempMin: ranged(raw["nozzleTempMin"], NOZZLE_RANGE),
    nozzleTempMax: ranged(raw["nozzleTempMax"], NOZZLE_RANGE),
    bedTempMin: ranged(raw["bedTempMin"], BED_RANGE),
    bedTempMax: ranged(raw["bedTempMax"], BED_RANGE),
    initialWeight: ranged(raw["initialWeight"], WEIGHT_RANGE),
    emptySpoolWeight: ranged(raw["emptySpoolWeight"], EMPTY_SPOOL_RANGE),
    price: ranged(raw["price"], PRICE_RANGE),
    barcode,
    url: httpsUrl(raw["url"]),
    sourceUrl: httpsUrl(raw["sourceUrl"]),
    imageUrl: httpsUrl(raw["imageUrl"]),
    dryingTemp: ranged(raw["dryingTemp"], DRYING_TEMP_RANGE),
    dryingHours: ranged(raw["dryingHours"], DRYING_HOURS_RANGE),
    buyLinks: sanitizeBuyLinks(raw["buyLinks"]),
    attribution: str(raw["attribution"], 500) ?? "",
    license: str(raw["license"], 500),
  };
}

/** Validates stored cache descriptions, one per provider. Damaged ones are dropped. */
export function sanitizeReferenceCacheMeta(raw: unknown): Record<string, ReferenceCacheMeta> {
  const out: Record<string, ReferenceCacheMeta> = {};
  if (!isObject(raw)) return out;
  for (const [providerId, value] of Object.entries(raw)) {
    if (!isProviderId(providerId) || !isObject(value)) continue;
    const key = str(value["key"], 40);
    const fetchedAt = num(value["fetchedAt"]);
    const catalogAt = num(value["catalogAt"]);
    const catalogId = str(value["catalogId"], 40);
    const ttl = num(value["ttlMs"]);
    const count = num(value["count"]);
    if (!key || fetchedAt === null || ttl === null || ttl < 0 || count === null || count <= 0)
      continue;
    out[providerId] = {
      providerId,
      key,
      fetchedAt,
      ...(catalogAt !== null ? { catalogAt } : {}),
      ...(catalogId ? { catalogId } : {}),
      ttlMs: Math.min(ttl, ttlMs(MAX_TTL_HOURS)),
      attribution: str(value["attribution"], 500) ?? "",
      license: str(value["license"], 500),
      sourceToken: str(value["sourceToken"], 120),
      via: value["via"] === "snapshot" ? "snapshot" : "fetch",
      count: Math.floor(count),
    };
  }
  return out;
}

/** Re-validates stored records; anything that does not fit is dropped rather than trusted. */
export function sanitizeFilaments(raw: unknown): ReferenceFilament[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_CACHED_FILAMENTS) return null;
  const filaments = raw
    .map(sanitizeFilament)
    .filter((filament): filament is ReferenceFilament => filament !== null);
  return filaments.length ? filaments : null;
}
