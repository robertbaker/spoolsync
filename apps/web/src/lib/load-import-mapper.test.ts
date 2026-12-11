import { expect, test } from "bun:test";

import { MAP_FIELDS } from "@spoolsync/core/import-mapper/fields";

import {
  convertedFilename,
  describeMappingNote,
  describeMappingProblem,
  isMappableFile,
  MAP_FIELD_LABELS,
} from "./load-import-mapper";

test("only text and JSON files are offered to the column mapper", () => {
  expect(isMappableFile("stock.CSV")).toBe(true);
  expect(isMappableFile(" export.json ")).toBe(true);
  expect(isMappableFile("sheet.tsv")).toBe(true);
  expect(isMappableFile("stock.xlsx")).toBe(false);
  expect(isMappableFile("backup.zip")).toBe(false);
});

test("every mapper field has a label and problems read as sentences", () => {
  for (const field of MAP_FIELDS) expect(MAP_FIELD_LABELS[field]).toBeTruthy();
  expect(describeMappingProblem({ kind: "identity" })).toBe(
    "Map at least a brand, material, or name column.",
  );
  expect(describeMappingProblem({ kind: "missing", header: "Brand" })).toBe(
    'The column "Brand" is not in this file.',
  );
  expect(
    describeMappingProblem({ kind: "duplicate", header: "Type", fields: ["material", "name"] }),
  ).toBe('The column "Type" is used for both Material and Color name.');
  expect(describeMappingNote("no-weight")).toContain("unknown remaining weight");
  expect(describeMappingNote("both-weights")).toContain("Remaining weight is used");
});

test("converted filenames are safe", () => {
  expect(convertedFilename("my sheet.csv")).toBe("my_sheet-spoolman.csv");
  expect(convertedFilename("../..csv")).toBe("inventory-spoolman.csv");
});
