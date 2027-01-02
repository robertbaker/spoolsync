import { GENERIC_FIELD_ALIASES, GENERIC_MAPPING } from "./mapping-presets";
import { REFERENCE_KEYS, type ReferenceKey, type ReferenceMapping } from "./mapping-types";
import { isRecord, parsePath } from "./record-paths";

const isKey = (key: string): key is ReferenceKey =>
  (REFERENCE_KEYS as readonly string[]).includes(key);

export type MappingResult =
  | { ok: true; mapping: ReferenceMapping }
  | { ok: false; errors: string[] };

/**
 * Validates a mapping a person wrote (or loaded from settings): `{ "records": "data.items",
 * "fields": { "vendor": ["manufacturer.name"], "colorHex": "hex" }, "weightUnit": "g" }`. Keys that
 * are left out use the generic aliases, so a mapping only names what differs. Unknown keys, bad
 * paths and wrong types are reported, never ignored silently.
 */
export function parseMapping(raw: unknown): MappingResult {
  if (!isRecord(raw)) return { ok: false, errors: ["The mapping must be a JSON object."] };
  const errors: string[] = [];
  const known = new Set(["records", "fields", "weightUnit"]);
  for (const key of Object.keys(raw))
    if (!known.has(key))
      errors.push(`Unknown mapping key "${key}". Use records, fields, weightUnit.`);

  let records = GENERIC_MAPPING.records;
  if (raw["records"] !== undefined) {
    const value = raw["records"];
    if (typeof value !== "string") errors.push('"records" must be text: a path, "" or "auto".');
    else if (value !== "" && value !== "auto" && !parsePath(value))
      errors.push(`"records" is not a valid path: ${JSON.stringify(value)}.`);
    else records = value;
  }

  let weightUnit = GENERIC_MAPPING.weightUnit;
  if (raw["weightUnit"] !== undefined) {
    const value = raw["weightUnit"];
    if (value === "g" || value === "kg" || value === "auto") weightUnit = value;
    else errors.push('"weightUnit" must be "g", "kg" or "auto".');
  }

  const fields: Partial<Record<ReferenceKey, readonly string[]>> = { ...GENERIC_FIELD_ALIASES };
  const given = raw["fields"];
  if (given !== undefined) {
    if (!isRecord(given)) errors.push('"fields" must be an object of key to path(s).');
    else
      for (const [key, value] of Object.entries(given)) {
        if (!isKey(key)) {
          errors.push(`Unknown field "${key}". Choose from: ${REFERENCE_KEYS.join(", ")}.`);
          continue;
        }
        const paths = typeof value === "string" ? [value] : value;
        if (
          !Array.isArray(paths) ||
          !paths.length ||
          paths.some((path) => typeof path !== "string" || !parsePath(path))
        ) {
          errors.push(`"${key}" needs a path or a list of paths such as "brand.name".`);
          continue;
        }
        fields[key] = [...new Set(paths as string[])];
      }
  }
  return errors.length
    ? { ok: false, errors }
    : { ok: true, mapping: { records, fields, weightUnit } };
}

/** The part of a mapping that differs from the generic one, for storing in settings. */
export function mappingOverrides(mapping: ReferenceMapping): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (mapping.records !== GENERIC_MAPPING.records) out["records"] = mapping.records;
  if (mapping.weightUnit !== GENERIC_MAPPING.weightUnit) out["weightUnit"] = mapping.weightUnit;
  const fields: Record<string, readonly string[]> = {};
  for (const key of REFERENCE_KEYS) {
    const paths = mapping.fields[key];
    const generic = GENERIC_FIELD_ALIASES[key];
    if (paths && (paths.length !== generic.length || paths.some((path, i) => path !== generic[i])))
      fields[key] = paths;
  }
  if (Object.keys(fields).length) out["fields"] = fields;
  return out;
}
