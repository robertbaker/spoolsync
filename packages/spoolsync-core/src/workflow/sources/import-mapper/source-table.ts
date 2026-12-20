import Papa from "papaparse";

import { csvInput } from "../../../file-formats/tabular";

/** Reads a CSV or JSON source file into rows keyed by column header. */

export const MAX_MAPPER_ROWS = 50_000;
const MAX_COLUMNS = 200;
const MAX_FLATTEN_DEPTH = 3;
const RECORD_KEYS = [
  "spools",
  "items",
  "data",
  "filaments",
  "inventory",
  "records",
  "rows",
  "results",
];

/**
 * One record, keyed by column header. The prototype is null so a header such as `__proto__` is just
 * a name.
 */
export type SourceRow = Record<string, string>;

export interface SourceTable {
  kind: "csv" | "json";
  headers: string[];
  rows: SourceRow[];
  /** 1-based numbers of CSV rows with more cells than headers; the extra cells are not read. */
  extraCellRows?: number[];
}

const newRow = (): SourceRow => Object.create(null) as SourceRow;

// ---- Reading a source file ------------------------------------------------------------------

function parseCsvTable(text: string): SourceTable {
  const input = csvInput(text);
  const parsed = Papa.parse<string[]>(input.text, {
    delimiter: input.delimiter,
    header: false,
    skipEmptyLines: true,
  });
  const fatal = parsed.errors.find((error) => error.type === "Quotes");
  if (fatal) throw new Error(`The CSV has an unclosed quote near row ${(fatal.row ?? 0) + 1}.`);
  const [headerRow, ...dataRows] = parsed.data;
  if (!headerRow || !headerRow.length) throw new Error("The file is empty.");
  const headers = headerRow.map((header) => String(header ?? "").trim());
  if (headers.some((header) => !header))
    throw new Error("The CSV has an unnamed column. Give each column a name and try again.");
  if (new Set(headers).size !== headers.length)
    throw new Error(
      "The CSV has duplicate column names. Give each column a unique name and try again.",
    );
  if (headers.length > MAX_COLUMNS)
    throw new Error(`The CSV has more than ${MAX_COLUMNS} columns.`);
  if (!dataRows.length) throw new Error("The file has a header but no rows.");
  if (dataRows.length > MAX_MAPPER_ROWS)
    throw new Error(`The file has more than ${MAX_MAPPER_ROWS.toLocaleString("en")} rows.`);
  const extraCellRows: number[] = [];
  const rows = dataRows.map((cells, index) => {
    if (cells.length > headers.length && cells.slice(headers.length).some((cell) => cell?.trim()))
      extraCellRows.push(index + 1);
    const row = newRow();
    headers.forEach((header, index) => {
      row[header] = String(cells[index] ?? "").trim();
    });
    return row;
  });
  return {
    kind: "csv",
    headers,
    rows,
    ...(extraCellRows.length ? { extraCellRows } : {}),
  };
}

function putColumn(row: SourceRow, name: string, value: string): void {
  if (!name) return;
  if (Object.hasOwn(row, name))
    throw new Error(
      `The JSON has a duplicate column after flattening: ${name}. Rename one of the fields and try again.`,
    );
  row[name] = value;
}

function flatten(value: unknown, prefix: string, depth: number, into: SourceRow): void {
  if (value === null || value === undefined) {
    putColumn(into, prefix, "");
    return;
  }
  if (typeof value !== "object") {
    putColumn(into, prefix, String(value).trim());
    return;
  }
  if (Array.isArray(value)) {
    if (value.every((item) => item === null || typeof item !== "object")) {
      putColumn(
        into,
        prefix,
        value
          .filter((item) => item !== null && item !== undefined)
          .map((item) => String(item).trim())
          .join("; "),
      );
      return;
    }
    if (depth >= MAX_FLATTEN_DEPTH) return;
    value.forEach((item, index) =>
      flatten(item, prefix ? `${prefix}.${index}` : String(index), depth + 1, into),
    );
    return;
  }
  if (depth >= MAX_FLATTEN_DEPTH) return;
  for (const [key, item] of Object.entries(value as Record<string, unknown>))
    flatten(item, prefix ? `${prefix}.${key}` : key, depth + 1, into);
}

const isRecord = (item: unknown): item is Record<string, unknown> =>
  !!item && typeof item === "object" && !Array.isArray(item);

function recordList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const container = value as Record<string, unknown>;
    let empty: unknown[] | undefined;
    for (const key of RECORD_KEYS) {
      const candidate = Object.hasOwn(container, key) ? container[key] : undefined;
      if (!Array.isArray(candidate)) continue;
      if (candidate.some(isRecord)) return candidate;
      empty ??= candidate;
    }
    const first = Object.values(container).find(
      (candidate) => Array.isArray(candidate) && candidate.some(isRecord),
    );
    if (Array.isArray(first)) return first;
    if (empty) return empty;
  }
  throw new Error(
    "The JSON has no list of records. Expect an array of objects, or an object holding one.",
  );
}

function parseJsonTable(text: string): SourceTable {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const records = recordList(value).filter(isRecord);
  if (!records.length) throw new Error("The JSON list has no records.");
  if (records.length > MAX_MAPPER_ROWS)
    throw new Error(`The file has more than ${MAX_MAPPER_ROWS.toLocaleString("en")} records.`);
  const headers: string[] = [];
  const seen = new Set<string>();
  const rows = records.map((record) => {
    const row = newRow();
    flatten(record, "", 0, row);
    for (const header of Object.keys(row)) {
      if (!seen.has(header)) {
        if (headers.length >= MAX_COLUMNS)
          throw new Error(`The JSON has more than ${MAX_COLUMNS} columns.`);
        seen.add(header);
        headers.push(header);
      }
    }
    return row;
  });
  if (!headers.length) throw new Error("The JSON records have no fields to map.");
  for (const row of rows)
    for (const header of headers) if (!Object.hasOwn(row, header)) row[header] = "";
  return { kind: "json", headers, rows };
}

/** Reads a CSV or JSON file into headers and rows, or throws a message fit for the person. */
export function parseSourceTable(text: string): SourceTable {
  const clean = text.replace(/^﻿/, "");
  if (!clean.trim()) throw new Error("The file is empty.");
  return /^\s*[[{]/.test(clean) ? parseJsonTable(clean) : parseCsvTable(clean);
}
