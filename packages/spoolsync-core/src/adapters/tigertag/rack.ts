import type { TigertagRack } from "./schema";

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const nonNegativeInt = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;

/**
 * Formats a TigerTag rack placement (`{ id, level, position, depth? }` or legacy flat `rack_id` /
 * `level` / `position`) into SpoolSync's shelf-position string: `"Unit - Tier 1, Slot 3"` or `"Unit -
 * Tier 1, Row B, Slot 3"` when depth > 1.
 */
export function rackLocation(
  record: Record<string, unknown>,
  racksById?: ReadonlyMap<string, TigertagRack>,
): string | null {
  const rackObj = isObject(record["rack"]) ? record["rack"] : null;
  const rackId =
    typeof rackObj?.["id"] === "string" && rackObj["id"].trim()
      ? rackObj["id"].trim()
      : typeof record["rack_id"] === "string" && record["rack_id"].trim()
        ? record["rack_id"].trim()
        : null;
  if (!rackId) return null;

  const level = nonNegativeInt(rackObj?.["level"] ?? record["level"]);
  const position = nonNegativeInt(rackObj?.["position"] ?? record["position"]);
  if (level === null || position === null) return null;

  const rack = racksById?.get(rackId);
  const unit =
    rack?.name?.trim() ||
    (typeof rackObj?.["name"] === "string" ? rackObj["name"].trim() : "") ||
    rackId;
  const depth = nonNegativeInt(rackObj?.["depth"] ?? record["depth"]) ?? 0;
  const hasDepth = (rack?.depth ?? 1) > 1 || depth > 0;
  const tier = hasDepth
    ? `Tier ${level + 1}, Row ${String.fromCharCode(65 + Math.min(25, depth))}`
    : `Tier ${level + 1}`;
  return `${unit} - ${tier}, Slot ${position + 1}`;
}

/** Parses `"Unit - Tier 1(, Row A)?, Slot 3"` into `{ unit, level, position, depth }` (0-based). */
export function parseRackLocation(location: string): {
  unit: string;
  level: number;
  position: number;
  depth: number;
} | null {
  const match = /^(.+?) - Tier (\d+)(?:, Row ([A-Z]))?, Slot (\d+)$/i.exec(location.trim());
  if (!match) return null;
  const unit = match[1]!.trim();
  const tier = Number(match[2]);
  const rowLetter = match[3]?.toUpperCase();
  const slot = Number(match[4]);
  if (!unit || tier < 1 || slot < 1) return null;
  const depth = rowLetter ? Math.max(0, rowLetter.charCodeAt(0) - 65) : 0;
  return { unit, level: tier - 1, position: slot - 1, depth };
}

/** Builds a case-insensitive lookup map from rack name to rack metadata. */
export function racksByNameMap(racks: readonly TigertagRack[]): Map<string, TigertagRack> {
  return new Map(racks.map((rack) => [rack.name.trim().toLowerCase(), rack]));
}

/**
 * Resolves a SpoolSync location string against loaded TigerTag racks. Returns `null` when clearing
 * the rack, a `{ id, level, position, depth? }` object when matched, or `undefined` when the
 * location does not match a known TigerTag rack slot.
 */
export function resolveRackCoord(
  value: unknown,
  racksByName?: ReadonlyMap<string, TigertagRack>,
): Record<string, unknown> | null | undefined {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "string" || !racksByName?.size) return undefined;
  const parsed = parseRackLocation(value);
  if (!parsed) return undefined;
  const rack = racksByName.get(parsed.unit.toLowerCase());
  if (!rack) return undefined;
  if (parsed.level >= rack.level || parsed.position >= rack.position) return undefined;
  if (parsed.depth >= (rack.depth ?? 1)) return undefined;
  return {
    id: rack.id,
    level: parsed.level,
    position: parsed.position,
    ...(parsed.depth > 0 ? { depth: parsed.depth } : {}),
  };
}
