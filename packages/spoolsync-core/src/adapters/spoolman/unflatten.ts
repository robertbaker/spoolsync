const NUMERIC = new Set([
  "id",
  "price",
  "remaining_weight",
  "initial_weight",
  "spool_weight",
  "used_weight",
  "density",
  "diameter",
  "weight",
  "settings_extruder_temp",
  "settings_bed_temp",
  "settings_extruder_temp_min",
  "settings_extruder_temp_max",
  "settings_bed_temp_min",
  "settings_bed_temp_max",
  "empty_spool_weight",
]);

/** Spoolman's CSV export prefixes text that a spreadsheet would run as a formula with a quote. */
const FORMULA_ESCAPE = /^'[=+\-@\t\r]/;

function unescapeFormula(value: string, spreadsheetEscapes: boolean): string {
  return spreadsheetEscapes && FORMULA_ESCAPE.test(value) ? value.slice(1) : value;
}

function coerce(key: string, value: unknown, spreadsheetEscapes: boolean): unknown {
  if (value === "" || value === undefined) return null;
  if (typeof value === "string") value = unescapeFormula(value, spreadsheetEscapes);
  const dotIndex = key.lastIndexOf(".");
  const leaf = dotIndex === -1 ? key : key.slice(dotIndex + 1);
  if (
    typeof value === "string" &&
    (NUMERIC.has(leaf) || leaf === "filament_id" || leaf === "vendor_id")
  ) {
    if (value.trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  if (leaf === "archived" && typeof value === "string") return value.toLowerCase() === "true";
  return value;
}

function mergeColumn(
  node: Record<string, unknown>,
  key: string,
  value: unknown,
  column: string,
): void {
  if (Object.hasOwn(node, key)) {
    const current = node[key];
    if (
      current &&
      value &&
      typeof current === "object" &&
      typeof value === "object" &&
      !Array.isArray(current) &&
      !Array.isArray(value)
    ) {
      for (const [child, item] of Object.entries(value))
        mergeColumn(current as Record<string, unknown>, child, item, column);
      return;
    }
    if (JSON.stringify(current) !== JSON.stringify(value))
      throw new Error(`Conflicting Spoolman export columns at ${column}.`);
    return;
  }
  Object.defineProperty(node, key, {
    value: typeof value === "object" && value !== null ? structuredClone(value) : value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** Turns dotted export columns into nested objects without changing the input row. */
export function unflatten(
  row: Record<string, unknown>,
  spreadsheetEscapes = false,
): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  for (const [key, raw] of Object.entries(row)) {
    const parts = key.split(".");
    const extraAt = parts.indexOf("extra");
    let node = out;
    const path = extraAt >= 0 ? [...parts.slice(0, extraAt), "extra"] : parts.slice(0, -1);
    for (const part of path) {
      if (part === "__proto__" || part === "constructor" || part === "prototype")
        throw new Error(`Unsupported Spoolman export column: ${key}.`);
      node[part] ??= Object.create(null);
      if (typeof node[part] !== "object" || Array.isArray(node[part]))
        throw new Error(`Conflicting Spoolman export columns at ${part}.`);
      node = node[part] as Record<string, unknown>;
    }
    if (extraAt >= 0) {
      const extraKey = parts.slice(extraAt + 1).join(".");
      if (raw !== null && raw !== undefined && raw !== "") {
        if (extraKey)
          mergeColumn(node, extraKey, unescapeFormula(String(raw), spreadsheetEscapes), key);
        else {
          if (typeof raw !== "object" || Array.isArray(raw))
            throw new Error(`Spoolman extra fields must be a map at ${key}.`);
          for (const [name, value] of Object.entries(raw))
            if (value !== null && value !== undefined && value !== "")
              mergeColumn(node, name, unescapeFormula(String(value), spreadsheetEscapes), key);
        }
      }
    } else {
      const leaf = parts.at(-1)!;
      const value = coerce(key, raw, spreadsheetEscapes);
      mergeColumn(node, leaf, value, key);
    }
  }
  const spool = out as Record<string, unknown> & {
    filament?: Record<string, unknown>;
  };
  if (
    spool["remaining_weight"] == null &&
    typeof spool["initial_weight"] === "number" &&
    typeof spool["used_weight"] === "number"
  ) {
    spool["remaining_weight"] = Math.max(0, spool["initial_weight"] - spool["used_weight"]);
  }
  // A vendor with no id and no name is an empty export cell group. One that has a name but lost
  // its id stays, so the schema reports the row as invalid instead of silently dropping the vendor.
  const vendor = spool.filament?.["vendor"] as Record<string, unknown> | null | undefined;
  if (vendor && vendor["id"] == null && vendor["name"] == null) spool.filament!["vendor"] = null;
  return out;
}
