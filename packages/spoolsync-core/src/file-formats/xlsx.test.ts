import { describe, expect, test } from "bun:test";

import { excelSerialToDate, readXlsx } from "./xlsx";
import { buildXlsx, buildZip } from "./xlsx-fixture";
import { listZipEntries } from "./zip";

describe("readXlsx", () => {
  const sheets = [
    {
      name: "Stock",
      rows: [
        ["Brand", "Qty", "Flag", "Note"],
        ["A & B <Co>", 12.5, true, { inline: "inline text" }],
        [null, null, null, "sparse"],
      ],
    },
    { name: "Other", rows: [["x"]] },
  ];

  test.each([false, true])(
    "reads shared strings, numbers, booleans (stored=%p)",
    async (stored) => {
      const workbook = await readXlsx(buildXlsx(sheets, { stored }));
      expect(workbook.sheets.map((sheet) => sheet.name)).toEqual(["Stock", "Other"]);
      expect(workbook.sheets[0]?.rows).toEqual([
        ["Brand", "Qty", "Flag", "Note"],
        ["A & B <Co>", 12.5, true, "inline text"],
        [null, null, null, "sparse"],
      ]);
      expect(workbook.sheets[0]?.rowNumbers).toEqual([1, 2, 3]);
    },
  );

  test("rejects files that are not workbooks", async () => {
    await expect(readXlsx(new TextEncoder().encode("Brand,Material\nA,PLA"))).rejects.toThrow(
      "not an Excel",
    );
    await expect(readXlsx(buildZip([{ name: "readme.txt", content: "hi" }]))).rejects.toThrow(
      "not an Excel",
    );
    await expect(readXlsx(new Uint8Array([0x50, 0x4b, 3, 4]))).rejects.toThrow("too small");
  });

  test("rejects a damaged archive instead of returning partial data", async () => {
    const bytes = buildXlsx(sheets);
    await expect(readXlsx(bytes.slice(0, bytes.length - 40))).rejects.toThrow("ZIP");
    const corrupted = bytes.slice();
    const entry = listZipEntries(bytes)[0]!;
    // Flip a byte inside the entry's compressed data (past the local header and file name).
    const position = entry.localHeaderOffset + 30 + entry.name.length + 4;
    corrupted[position] = (corrupted[position] ?? 0) ^ 0xff;
    await expect(readXlsx(corrupted)).rejects.toThrow();
  });
});

describe("readXlsx hostile markup", () => {
  const workbook = (sheet: string, sharedStrings?: string) =>
    buildZip([
      {
        name: "xl/workbook.xml",
        content: '<workbook><sheets><sheet name="Stock" r:id="rId1"/></sheets></workbook>',
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        content:
          '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      },
      { name: "xl/worksheets/sheet1.xml", content: sheet },
      ...(sharedStrings ? [{ name: "xl/sharedStrings.xml", content: sharedStrings }] : []),
    ]);

  test("unterminated tags do not make parsing quadratic", async () => {
    const started = performance.now();
    const rows = '<row r="1"><c r="A1"><v>1</v></c>'.repeat(30_000);
    const parsed = await readXlsx(
      workbook(`<worksheet><sheetData>${rows}</sheetData></worksheet>`),
    );
    await readXlsx(workbook("<worksheet/>", `<sst>${"<si><t>x".repeat(30_000)}</sst>`));
    expect(parsed.sheets[0]?.rows).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test("rejects sparse rows that would pad far beyond the file size", async () => {
    const rows = '<row r="1"><c r="XFD1"><v>1</v></c></row>'.repeat(2000);
    await expect(
      readXlsx(workbook(`<worksheet><sheetData>${rows}</sheetData></worksheet>`)),
    ).rejects.toThrow("too large");
  });

  test("an empty shared-string index is not the first string", async () => {
    const cell = '<row r="1"><c r="A1" t="s"><v></v></c></row>';
    const parsed = await readXlsx(
      workbook(
        `<worksheet><sheetData>${cell}</sheetData></worksheet>`,
        "<sst><si><t>first</t></si></sst>",
      ),
    );
    expect(parsed.sheets[0]?.rows).toEqual([[null]]);
  });
});

describe("excelSerialToDate", () => {
  test("converts serials and rejects out-of-range values", () => {
    expect(excelSerialToDate(46328)).toBe("2026-11-02");
    expect(excelSerialToDate(45292.75)).toBe("2024-01-01");
    expect(excelSerialToDate(0)).toBeNull();
    expect(excelSerialToDate(Number.NaN)).toBeNull();
  });

  test("handles the 1900 leap-year boundary and the last supported calendar day", () => {
    expect(excelSerialToDate(1)).toBe("1900-01-01");
    expect(excelSerialToDate(59.5)).toBe("1900-02-28");
    expect(excelSerialToDate(60.5)).toBeNull();
    expect(excelSerialToDate(61)).toBe("1900-03-01");
    expect(excelSerialToDate(2958465.75)).toBe("9999-12-31");
  });
});
