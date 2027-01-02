import { listZipEntries, readZipText, ZipError } from "./zip";

/** A spreadsheet cell value after shared-string and type resolution. */
export type XlsxCell = string | number | boolean | null;

export interface XlsxSheet {
  name: string;
  /** Rows by position; `rowNumbers[i]` is the 1-based sheet row that `rows[i]` came from. */
  rows: XlsxCell[][];
  rowNumbers: number[];
}

export interface XlsxWorkbook {
  sheets: XlsxSheet[];
  date1904: boolean;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isInteger(code) &&
        code >= 0 &&
        code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : match;
    }
    // XML entity names are case-sensitive: `&AMP;` is not `&amp;`.
    return Object.hasOwn(ENTITIES, body) ? ENTITIES[body]! : match;
  });
}

function attribute(attributes: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
  const value = match?.[1] ?? match?.[2];
  return value === undefined ? undefined : decodeXml(value);
}

/**
 * Walks the elements named `name` (any namespace prefix) with `indexOf` scans instead of lazy
 * regexes, so an unterminated tag in a hostile file ends the walk rather than rescanning the rest
 * of the document once per tag. Self-closing tags such as `<c/>` have an undefined body.
 *
 * @yields Each element's attribute text and body.
 */
function* elements(
  xml: string,
  name: string,
): Generator<{ attributes: string; body: string | undefined }> {
  const open = new RegExp(`<(?:(\\w+):)?${name}\\b`, "g");
  for (;;) {
    const start = open.exec(xml);
    if (!start) return;
    const tagEnd = xml.indexOf(">", open.lastIndex);
    if (tagEnd < 0) return;
    const attributes = xml.slice(open.lastIndex, tagEnd);
    if (attributes.endsWith("/")) {
      open.lastIndex = tagEnd + 1;
      yield { attributes: attributes.slice(0, -1), body: undefined };
      continue;
    }
    const closing = `</${start[1] ? `${start[1]}:` : ""}${name}>`;
    const close = xml.indexOf(closing, tagEnd + 1);
    if (close < 0) return;
    open.lastIndex = close + closing.length;
    yield { attributes, body: xml.slice(tagEnd + 1, close) };
  }
}

/**
 * Walks the start tags named `name`, for attribute-only elements.
 *
 * @yields The attribute text of each tag.
 */
function* startTags(xml: string, name: string): Generator<string> {
  const open = new RegExp(`<(?:\\w+:)?${name}\\b`, "g");
  while (open.exec(xml)) {
    const tagEnd = xml.indexOf(">", open.lastIndex);
    if (tagEnd < 0) return;
    yield xml.slice(open.lastIndex, tagEnd).replace(/\/$/, "");
    open.lastIndex = tagEnd + 1;
  }
}

/** The body of the first `<name>` element, or `undefined` when there is none. */
function firstBody(xml: string | undefined, name: string): string | undefined {
  for (const element of elements(xml ?? "", name)) return element.body;
  return undefined;
}

/** Removes `<rPh>` phonetic hints without a lazy regex that rescans on every unclosed tag. */
function withoutPhonetics(xml: string): string {
  let kept = "";
  let position = 0;
  const open = /<(?:(\w+):)?rPh\b/g;
  for (let start = open.exec(xml); start; start = open.exec(xml)) {
    const closing = `</${start[1] ? `${start[1]}:` : ""}rPh>`;
    const close = xml.indexOf(closing, open.lastIndex);
    if (close < 0) break;
    kept += xml.slice(position, start.index);
    position = close + closing.length;
    open.lastIndex = position;
  }
  return kept + xml.slice(position);
}

/** Concatenates the `<t>` runs of a shared or inline string, skipping phonetic hints. */
function stringText(xml: string): string {
  let text = "";
  for (const element of elements(withoutPhonetics(xml), "t")) text += decodeXml(element.body ?? "");
  return text;
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  for (const element of elements(xml, "si")) strings.push(stringText(element.body ?? ""));
  return strings;
}

function columnIndex(reference: string): number {
  const letters = /^[A-Za-z]+/.exec(reference)?.[0].toUpperCase() ?? "";
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function parseCell(
  attributes: string,
  body: string | undefined,
  sharedStrings: readonly string[],
): XlsxCell {
  const type = attribute(attributes, "t");
  if (type === "inlineStr") return stringText(firstBody(body, "is") ?? "");
  const value = firstBody(body, "v");
  if (value === undefined) return null;
  switch (type) {
    case "s": {
      const text = value.trim() === "" ? undefined : sharedStrings[Number(value)];
      return text === undefined ? null : text;
    }
    case "str":
    case "d":
      return decodeXml(value);
    case "b":
      return value.trim() === "1";
    case "e":
      return null;
    default: {
      const number = Number(value);
      return value.trim() !== "" && Number.isFinite(number) ? number : decodeXml(value);
    }
  }
}

/** Padding a sparse row out to its last column can dwarf the file, so bound the cells per workbook. */
const MAX_CELLS = 10_000_000;

function parseSheet(
  name: string,
  xml: string,
  sharedStrings: readonly string[],
  budget: { cells: number },
): XlsxSheet {
  const rows: XlsxCell[][] = [];
  const rowNumbers: number[] = [];
  let fallbackRow = 0;
  for (const rowElement of elements(xml, "row")) {
    fallbackRow++;
    const rowNumber = Number(attribute(rowElement.attributes, "r")) || fallbackRow;
    fallbackRow = rowNumber;
    const cells: XlsxCell[] = [];
    let nextColumn = 0;
    for (const cellElement of elements(rowElement.body ?? "", "c")) {
      const attributes = cellElement.attributes;
      const reference = attribute(attributes, "r");
      const column = reference ? columnIndex(reference) : nextColumn;
      if (column < 0 || column > 16383) continue;
      nextColumn = column + 1;
      budget.cells += Math.max(0, column + 1 - cells.length);
      if (budget.cells > MAX_CELLS)
        throw new ZipError("A file inside this spreadsheet is too large to read.");
      while (cells.length < column) cells.push(null);
      cells[column] = parseCell(attributes, cellElement.body, sharedStrings);
    }
    rows.push(cells);
    rowNumbers.push(rowNumber);
  }
  return { name, rows, rowNumbers };
}

function resolveTarget(target: string): string {
  const absolute = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const parts: string[] = [];
  for (const part of absolute.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** Reads every worksheet of an `.xlsx` workbook into plain cell values. */
export async function readXlsx(bytes: Uint8Array): Promise<XlsxWorkbook> {
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new ZipError("This is not an Excel (.xlsx) workbook.");
  const entries = listZipEntries(bytes);
  const workbookXml = await readZipText(bytes, entries, "xl/workbook.xml");
  if (!workbookXml) throw new ZipError("This is not an Excel (.xlsx) workbook.");
  const properties = startTags(workbookXml, "workbookPr").next().value ?? "";
  const date1904 = attribute(properties, "date1904");
  const relsXml = (await readZipText(bytes, entries, "xl/_rels/workbook.xml.rels")) ?? "";
  const targets = new Map<string, string>();
  for (const attributes of startTags(relsXml, "Relationship")) {
    const id = attribute(attributes, "Id");
    const target = attribute(attributes, "Target");
    if (id && target) targets.set(id, resolveTarget(target));
  }
  const sharedStrings = parseSharedStrings(
    await readZipText(bytes, entries, "xl/sharedStrings.xml"),
  );

  const sheets: XlsxSheet[] = [];
  let totalSheetChars = 0;
  const maxTotalChars = 64 * 1024 * 1024;
  const budget = { cells: 0 };
  for (const attributes of startTags(workbookXml, "sheet")) {
    if (attribute(attributes, "state") === "veryHidden") continue;
    const name = attribute(attributes, "name");
    const relationship = attribute(attributes, "r:id") ?? attribute(attributes, "id");
    const path = relationship ? targets.get(relationship) : undefined;
    if (!name || !path) continue;
    const sheetXml = await readZipText(bytes, entries, path);
    if (sheetXml === undefined) continue;
    totalSheetChars += sheetXml.length;
    if (totalSheetChars > maxTotalChars)
      throw new ZipError("A file inside this spreadsheet is too large to read.");
    sheets.push(parseSheet(name, sheetXml, sharedStrings, budget));
  }
  return { sheets, date1904: date1904 === "1" || date1904 === "true" };
}

/** Converts an Excel date serial to `YYYY-MM-DD`, or `null` for an invalid calendar date. */
export function excelSerialToDate(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial)) return null;
  const day = Math.floor(serial);
  const maxDay = date1904 ? 2957003 : 2958465;
  if (day < (date1904 ? 0 : 1) || day > maxDay) return null;
  // Excel's 1900 system reserves serial 60 for the fictitious February 29, 1900.
  if (!date1904 && day === 60) return null;
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, day < 60 ? 31 : 30);
  const date = new Date(epoch + day * 86_400_000);
  return date.toISOString().slice(0, 10);
}
