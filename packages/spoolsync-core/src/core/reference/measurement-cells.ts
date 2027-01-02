import {
  parseDecimal,
  parseDiameter,
  parsePrice,
  parseTemperature,
  parseWeight,
} from "../cleanup/numbers";
import { pick } from "./cell-values";
import type { ReferenceMapping } from "./mapping";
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
} from "./ranges";

function numberCell(value: string | number | null, dotIsDecimal = false): number | null {
  if (typeof value === "number") return value;
  if (value === null) return null;
  // "1.240" g/cm3 or "1.250" kg is a decimal, not one thousand two hundred forty.
  if (dotIsDecimal && /^\d+\.\d+$/.test(value)) return Number(value);
  const parsed = parseDecimal(value);
  return parsed ? parsed.value : null;
}

function temperature(
  value: string | number | null,
  range: readonly [number, number],
  label: string,
  warnings: string[],
): number | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? { celsius: value } : parseTemperature(value);
  if (!parsed || !inRange(parsed.celsius, range)) {
    warnings.push(`${label} ${JSON.stringify(value)} was not a usable temperature.`);
    return null;
  }
  return Math.round(parsed.celsius);
}

/** `190-220`, `190 – 220 °C`, `190 to 220`: the two ends in Celsius, or `null`. */
export function parseTemperatureRange(
  input: string | number | null,
): { min: number; max: number } | null {
  if (typeof input !== "string") return null;
  const match =
    /^\s*(\d{1,3}(?:[.,]\d+)?)\s*(?:°|º)?\s*([CF])?\s*(?:-|–|—|~|\/|to|\.\.)\s*(\d{1,3}(?:[.,]\d+)?)\s*(?:°|º)?\s*([CF])?\s*$/i.exec(
      input,
    );
  if (!match) return null;
  const unit = (match[4] ?? match[2] ?? "C").toUpperCase();
  const convert = (raw: string) => {
    const value = Number(raw.replace(",", "."));
    return Math.round(unit === "F" ? ((value - 32) * 5) / 9 : value);
  };
  const [a, b] = [convert(match[1]!), convert(match[3]!)];
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/**
 * Grams from a weight cell. Text that names a unit ("1 kg") is converted by `parseWeight`; a bare
 * number is read in the mapping's unit, where `auto` takes 10 or less as kilograms (no spool or
 * empty spool weighs that little in grams).
 */
function weight(
  value: string | number | null,
  mapping: ReferenceMapping,
  range: readonly [number, number],
  label: string,
  warnings: string[],
): number | null {
  if (value === null) return null;
  const reject = (): null => {
    warnings.push(`${label} ${JSON.stringify(value)} was not a usable weight.`);
    return null;
  };
  let grams: number;
  if (typeof value === "number") grams = value;
  else {
    const parsed = parseWeight(value);
    if (!parsed) return reject();
    if (parsed.unit !== null) return inRange(parsed.grams, range) ? parsed.grams : reject();
    // The exact number, because `parsed.grams` is rounded for grams and this may yet be kilograms.
    grams = numberCell(value, mapping.weightUnit === "kg") ?? parsed.grams;
  }
  if (mapping.weightUnit === "kg" || (mapping.weightUnit === "auto" && grams > 0 && grams <= 10))
    grams *= 1000;
  grams = Math.round(grams * 10) / 10;
  return inRange(grams, range) ? grams : reject();
}

export function readMeasurements(record: unknown, mapping: ReferenceMapping, warnings: string[]) {
  const diameterRaw = pick(record, mapping, "diameter");
  let diameter: number | null = null;
  if (diameterRaw !== null) {
    diameter = typeof diameterRaw === "number" ? diameterRaw : parseDiameter(diameterRaw);
    if (diameter === null || !inRange(diameter, DIAMETER_RANGE)) {
      warnings.push(`Diameter ${JSON.stringify(diameterRaw)} was not usable.`);
      diameter = null;
    }
  }
  const densityRaw = numberCell(pick(record, mapping, "density"), true);
  let density: number | null = null;
  if (densityRaw !== null) {
    if (inRange(densityRaw, DENSITY_RANGE)) density = densityRaw;
    else warnings.push(`Density ${densityRaw} was not usable.`);
  }

  let nozzleTempMin = temperature(
    pick(record, mapping, "nozzleTempMin"),
    NOZZLE_RANGE,
    "Nozzle temperature",
    warnings,
  );
  let nozzleTempMax = temperature(
    pick(record, mapping, "nozzleTempMax"),
    NOZZLE_RANGE,
    "Nozzle temperature",
    warnings,
  );
  let bedTempMin = temperature(
    pick(record, mapping, "bedTempMin"),
    BED_RANGE,
    "Bed temperature",
    warnings,
  );
  let bedTempMax = temperature(
    pick(record, mapping, "bedTempMax"),
    BED_RANGE,
    "Bed temperature",
    warnings,
  );
  // A written range fills only the ends the record does not state itself.
  const nozzleRange = parseTemperatureRange(pick(record, mapping, "nozzleTempRange"));
  if (
    nozzleRange &&
    inRange(nozzleRange.min, NOZZLE_RANGE) &&
    inRange(nozzleRange.max, NOZZLE_RANGE)
  ) {
    nozzleTempMin ??= nozzleRange.min;
    nozzleTempMax ??= nozzleRange.max;
  }
  const bedRange = parseTemperatureRange(pick(record, mapping, "bedTempRange"));
  if (bedRange && inRange(bedRange.min, BED_RANGE) && inRange(bedRange.max, BED_RANGE)) {
    bedTempMin ??= bedRange.min;
    bedTempMax ??= bedRange.max;
  }
  if (nozzleTempMin !== null && nozzleTempMax !== null && nozzleTempMin > nozzleTempMax) {
    warnings.push("Nozzle temperatures were reversed; both were dropped.");
    nozzleTempMin = nozzleTempMax = null;
  }
  if (bedTempMin !== null && bedTempMax !== null && bedTempMin > bedTempMax) {
    warnings.push("Bed temperatures were reversed; both were dropped.");
    bedTempMin = bedTempMax = null;
  }

  const initialWeight = weight(
    pick(record, mapping, "initialWeight"),
    mapping,
    WEIGHT_RANGE,
    "Net weight",
    warnings,
  );
  const emptySpoolWeight = weight(
    pick(record, mapping, "emptySpoolWeight"),
    mapping,
    EMPTY_SPOOL_RANGE,
    "Spool weight",
    warnings,
  );

  const priceRaw = pick(record, mapping, "price");
  let price: number | null = null;
  if (priceRaw !== null) {
    const parsed = typeof priceRaw === "number" ? priceRaw : parsePrice(priceRaw)?.amount;
    if (parsed !== undefined && parsed !== null && inRange(parsed, PRICE_RANGE))
      price = Math.round(parsed * 100) / 100;
    else warnings.push(`Price ${JSON.stringify(priceRaw)} was not usable.`);
  }

  const dryingTempRaw = numberCell(pick(record, mapping, "dryingTemp"), true);
  const dryingTemp =
    dryingTempRaw !== null && inRange(dryingTempRaw, DRYING_TEMP_RANGE)
      ? Math.round(dryingTempRaw)
      : null;
  const dryingHoursRaw = numberCell(pick(record, mapping, "dryingHours"), true);
  const dryingHours =
    dryingHoursRaw !== null && inRange(dryingHoursRaw, DRYING_HOURS_RANGE)
      ? Math.round(dryingHoursRaw * 10) / 10
      : null;

  return {
    diameter,
    density,
    nozzleTempMin,
    nozzleTempMax,
    bedTempMin,
    bedTempMax,
    initialWeight,
    emptySpoolWeight,
    price,
    dryingTemp,
    dryingHours,
  };
}
