import type { WeightUnit } from "@spoolsync/core/core/weight-units";
import { gramsToUnit } from "@spoolsync/web-shared/features/units/units";
import { parseScaleInput } from "@spoolsync/web-shared/features/weigh-in/saved-tares";

/** A weight as the visitor would type it: in the display unit, no unit suffix, no grouping. */
export function weightInputValue(grams: number, unit: WeightUnit): string {
  const scale = unit === "oz" ? 100 : 10;
  return String(Math.round(gramsToUnit(grams, unit) * scale) / scale);
}

/** Re-expresses a typed weight in another unit, leaving text that is not a weight alone. */
export function convertTypedWeight(raw: string, from: WeightUnit, to: WeightUnit): string {
  if (from === to || raw.trim() === "") return raw;
  const grams = parseScaleInput(raw, from);
  return typeof grams === "number" ? weightInputValue(grams, to) : raw;
}
