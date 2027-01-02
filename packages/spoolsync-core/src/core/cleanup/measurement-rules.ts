import type { ComparableField } from "../model";
import { parseDiameter, parsePrice, parseTemperature, parseWeight } from "./numbers";
import { isNumber, output, quote, step, warn } from "./rule-output";
import type { CleanupConfidence, CleanupRule } from "./types";

/** Standard filament diameters in millimetres. */
export const STANDARD_DIAMETERS: readonly number[] = [1.75, 2.85, 3];
/** A single spool above this price is flagged as implausible (a total, cents, or a typo). */
export const PRICE_WARN_ABOVE = 500;
/** Net weights below this many grams look like kilograms; above the upper bound, like a typo. */
export const WEIGHT_LOOKS_LIKE_KG_BELOW = 10;
export const WEIGHT_WARN_ABOVE = 10_000;

const NOISE = 1e-6;

export const diameter: CleanupRule = {
  id: "diameter",
  label: "Filament diameter",
  description:
    "Reads 1,75 or 1.75mm as 1.75, fixes 175 or 1750 (hundredths and thousandths of a mm) and rounds values very close to 1.75, 2.85 or 3. Other sizes are flagged.",
  run({ draft }) {
    const out = output();
    const original = draft.diameter;
    let value: number;
    let confidence: CleanupConfidence = "safe";
    const reasons: string[] = [];
    if (typeof original === "string") {
      if (!original.trim()) return out;
      const parsed = parseDiameter(original);
      if (parsed === null) {
        warn(out, "diameter", `Diameter ${quote(original)} is not a number.`);
        return out;
      }
      value = parsed;
      reasons.push(`Read ${quote(original)} as ${parsed} mm.`);
    } else if (isNumber(original)) value = original;
    else return out;

    if (value >= 100 && value <= 300) {
      value /= 100;
      confidence = "review";
      reasons.push("Looks like hundredths of a millimetre.");
    } else if (value >= 1000 && value <= 3500) {
      value /= 1000;
      confidence = "review";
      reasons.push("Looks like micrometres.");
    }
    const near = STANDARD_DIAMETERS.reduce((best, size) =>
      Math.abs(size - value) < Math.abs(best - value) ? size : best,
    );
    const gap = Math.abs(near - value);
    if (gap > 0 && gap <= 0.05 + 1e-9) {
      if (gap > 0.0005) {
        confidence = "review";
        reasons.push(`Close to the standard ${near} mm.`);
      } else reasons.push("Rounded.");
      value = near;
    } else if (gap > 0.0005) {
      warn(
        out,
        "diameter",
        value <= 0
          ? `Diameter ${value} mm is not possible.`
          : `Diameter ${Math.round(value * 1000) / 1000} mm is not a standard size (1.75, 2.85 or 3).`,
      );
    }
    if (value !== original) step(out, "diameter", value, confidence, reasons.join(" "));
    return out;
  },
};

export const price: CleanupRule = {
  id: "price",
  label: "Prices",
  description:
    "Reads prices written with symbols or either decimal convention ($24,99, 24.99 USD, € 1.299,00) as a plain number. Zero, negative and very high prices are flagged, never changed.",
  run({ draft }) {
    const out = output();
    const original = draft.price;
    let value: number;
    let confidence: CleanupConfidence = "safe";
    let reason = "";
    if (typeof original === "string") {
      if (!original.trim()) return out;
      const parsed = parsePrice(original);
      if (!parsed) {
        warn(out, "price", `Price ${quote(original)} is not a number.`);
        return out;
      }
      value = parsed.amount;
      if (parsed.ambiguous) confidence = "review";
      reason = `Read ${quote(original)} as ${value}${
        parsed.currency ? ` (${parsed.currency}; only the amount is stored)` : ""
      }${parsed.ambiguous ? ". The separator could mean thousands or decimals" : ""}.`;
    } else if (isNumber(original)) {
      value = original;
      const cents = Math.round(original * 100) / 100;
      if (cents !== original) {
        value = cents;
        if (Math.abs(cents - original) > NOISE) confidence = "review";
        reason = `Rounded to ${cents}.`;
      }
    } else {
      if (typeof original === "number") warn(out, "price", "Price is not a finite number.");
      return out;
    }
    if (value !== original) step(out, "price", value, confidence, reason);
    if (value < 0) warn(out, "price", `Price ${value} is negative.`);
    else if (value === 0) warn(out, "price", "Price is 0; set it or leave it blank.");
    else if (value > PRICE_WARN_ABOVE)
      warn(
        out,
        "price",
        `Price ${value} is unusually high for one spool; check it is not a total or in cents.`,
      );
    return out;
  },
};

const WEIGHT_FIELDS = ["initialWeight", "remainingWeight", "emptySpoolWeight"] as const;

export const weight: CleanupRule = {
  id: "weight",
  label: "Weights",
  description:
    "Reads weights written with units (1kg, 250 g) as grams and removes rounding noise. Negative weights, more left than the full weight, and values that look like kilograms are flagged, not changed.",
  run({ draft }) {
    const out = output();
    const final: Partial<Record<(typeof WEIGHT_FIELDS)[number], number>> = {};
    for (const field of WEIGHT_FIELDS) {
      const original = draft[field];
      let value: number;
      if (typeof original === "string") {
        if (!original.trim()) continue;
        const parsed = parseWeight(original);
        if (!parsed) {
          warn(out, field, `Weight ${quote(original)} is not a number with a weight unit.`);
          continue;
        }
        value = parsed.grams;
        const plain = (parsed.unit === null || parsed.unit === "g") && !parsed.ambiguous;
        step(
          out,
          field,
          value,
          plain ? "safe" : "review",
          `Read ${quote(original)} as ${value} g${
            parsed.unit && parsed.unit !== "g" ? ` (converted from ${parsed.unit})` : ""
          }.`,
        );
      } else if (isNumber(original)) {
        value = original;
        const rounded = Math.round(original * 10) / 10;
        if (rounded !== original && Math.abs(rounded - original) < NOISE) {
          value = rounded;
          step(out, field, rounded, "safe", "Removed rounding noise.");
        }
      } else continue;
      final[field] = value;
    }
    for (const field of WEIGHT_FIELDS) {
      const value = final[field];
      if (value === undefined) continue;
      if (value < 0) warn(out, field, `Weight ${value} g is negative.`);
      else if (value > WEIGHT_WARN_ABOVE)
        warn(out, field, `Weight ${value} g is over 10 kg; check the unit.`);
    }
    const full = final.initialWeight;
    if (full !== undefined && full > 0 && full < WEIGHT_LOOKS_LIKE_KG_BELOW)
      warn(
        out,
        "initialWeight",
        `Net weight ${full} g looks like kilograms. Weights are stored in grams.`,
      );
    const left = final.remainingWeight;
    if (full !== undefined && left !== undefined && left > full + 0.5)
      warn(out, "remainingWeight", `Remaining ${left} g is more than the full weight ${full} g.`);
    const empty = final.emptySpoolWeight;
    if (full !== undefined && empty !== undefined && full > 0 && empty > full)
      warn(
        out,
        "emptySpoolWeight",
        `Empty spool ${empty} g is heavier than the filament ${full} g.`,
      );
    return out;
  },
};

const NOZZLE_RANGE = [100, 500] as const;
const BED_RANGE = [0, 200] as const;
const TEMPERATURE_PAIRS = [
  ["nozzleTempMin", "nozzleTempMax", "nozzle", NOZZLE_RANGE],
  ["bedTempMin", "bedTempMax", "bed", BED_RANGE],
] as const;

export const temperature: CleanupRule = {
  id: "temperature",
  label: "Temperatures",
  description:
    "Reads 210°C or 210 C as 210 and swaps a minimum that is above its maximum (for you to confirm). Temperatures outside a plausible range are flagged.",
  run({ draft }) {
    const out = output();
    const final = new Map<ComparableField, number>();
    for (const [low, high] of TEMPERATURE_PAIRS)
      for (const field of [low, high]) {
        const original = draft[field];
        let value: number;
        if (typeof original === "string") {
          if (!original.trim()) continue;
          const parsed = parseTemperature(original);
          if (!parsed) {
            warn(out, field, `Temperature ${quote(original)} is not a number.`);
            continue;
          }
          value = parsed.celsius;
          step(
            out,
            field,
            value,
            parsed.converted ? "review" : "safe",
            `Read ${quote(original)} as ${value} °C${parsed.converted ? " (converted from Fahrenheit)" : ""}.`,
          );
        } else if (isNumber(original)) {
          value = original;
          const rounded = Math.round(original);
          if (rounded !== original && Math.abs(rounded - original) < NOISE) {
            value = rounded;
            step(out, field, rounded, "safe", "Removed rounding noise.");
          }
        } else continue;
        final.set(field, value);
      }
    for (const [low, high, label, [min, max]] of TEMPERATURE_PAIRS) {
      for (const field of [low, high]) {
        const value = final.get(field);
        if (value !== undefined && (value < min || value > max))
          warn(out, field, `${value} °C is outside the usual ${label} range (${min}-${max} °C).`);
      }
      const a = final.get(low);
      const b = final.get(high);
      // A maximum of 0 is an unset value (adapters write 0 for none), so it is not a real maximum.
      if (a !== undefined && b !== undefined && b > 0 && a > b) {
        const bundle = `${label}-temp-order`;
        const reason = `Minimum ${a} °C is above maximum ${b} °C; swapped.`;
        step(out, low, b, "review", reason, bundle);
        step(out, high, a, "review", reason, bundle);
      }
    }
    return out;
  },
};
