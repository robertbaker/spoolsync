import type { ReferenceMapping } from "./mapping-types";

/** Names compare without case, accents, punctuation, or a unit in brackets at the end. */
export function fieldKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[([{][^)\]}]*[)\]}]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

const MAX_PATH_LENGTH = 200;
const MAX_SEGMENTS = 12;
const PATH_PATTERN = /^[\p{L}\p{N}_\-. [\]$:]+$/u;

/** Splits `a.b[0].c` into `["a", "b", 0, "c"]`. Returns `null` for a path that does not parse. */
export function parsePath(path: string): Array<string | number> | null {
  const text = path.trim();
  if (!text || text.length > MAX_PATH_LENGTH || !PATH_PATTERN.test(text)) return null;
  const segments: Array<string | number> = [];
  for (const part of text.split(".")) {
    const match = /^([^[\]]*)((?:\[\d{1,6}\])*)$/.exec(part);
    if (!match) return null;
    if (match[1]) segments.push(match[1]);
    else if (!match[2]) return null;
    for (const index of match[2]!.matchAll(/\[(\d{1,6})\]/g)) segments.push(Number(index[1]));
  }
  return segments.length && segments.length <= MAX_SEGMENTS ? segments : null;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function child(value: unknown, segment: string | number): unknown {
  if (typeof segment === "number") return Array.isArray(value) ? value[segment] : undefined;
  if (!isRecord(value)) return undefined;
  if (Object.hasOwn(value, segment)) return value[segment];
  const wanted = fieldKey(segment);
  if (!wanted) return undefined;
  const key = Object.keys(value)
    .sort()
    .find((candidate) => fieldKey(candidate) === wanted);
  return key === undefined ? undefined : value[key];
}

/** Reads a path from parsed JSON or a CSV row; segments match exactly, then by `fieldKey`. */
export function readPath(value: unknown, path: string): unknown {
  const segments = parsePath(path);
  if (!segments) return undefined;
  let current: unknown = value;
  for (const segment of segments) {
    current = child(current, segment);
    if (current === undefined || current === null) return undefined;
  }
  return current;
}

const CONTAINER_KEYS = [
  "filaments",
  "items",
  "results",
  "data",
  "records",
  "entries",
  "products",
  "colors",
  "swatches",
  "spools",
];

const isListOfObjects = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.length > 0 && value.every(isRecord);

/** Finds the list of records in a JSON document according to the mapping. */
export function recordsOf(document: unknown, mapping: ReferenceMapping): unknown[] | null {
  if (mapping.records === "") return Array.isArray(document) ? document : null;
  if (mapping.records !== "auto") {
    const found = readPath(document, mapping.records);
    return Array.isArray(found) ? found : null;
  }
  if (Array.isArray(document)) return document;
  if (!isRecord(document)) return null;
  for (const wanted of CONTAINER_KEYS) {
    const key = Object.keys(document)
      .sort()
      .find((candidate) => fieldKey(candidate) === wanted);
    if (key === undefined) continue;
    const value = document[key];
    if (Array.isArray(value)) return value;
    if (isRecord(value)) {
      const nested = recordsOf(value, mapping);
      if (nested) return nested;
    }
  }
  const lists = Object.values(document).filter(isListOfObjects);
  return lists.length === 1 ? lists[0]! : null;
}
