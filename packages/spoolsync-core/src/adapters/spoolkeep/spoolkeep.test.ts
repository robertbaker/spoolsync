import { describe, expect, test } from "bun:test";

import { loadSpoolKeepJson } from ".";

const record = (overrides: Record<string, unknown>) => ({
  id: "R",
  brand: "Creality",
  family: "PLA",
  color: "blue",
  ...overrides,
});

describe("loadSpoolKeepJson", () => {
  test("keeps a single-quantity entry's ID and maps its fields", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([
        record({
          exactType: "PLA+",
          reference: "SKU9",
          price: 22,
          note: "n",
          diameter: 1.75,
          nozzleTempMin: 200,
          nozzleTempMax: 220,
          bedTempMin: 50,
          bedTempMax: 60,
          newQuantity: 1,
          usedQuantity: 0,
        }),
      ]),
    );
    expect(result.warnings).toEqual([]);
    expect(result.spools).toHaveLength(1);
    expect(result.spools[0]).toMatchObject({
      sourceId: "R",
      crossIds: { spoolkeepId: "R" },
      vendor: "Creality",
      material: "PLA+",
      name: "blue",
      colors: [],
      upc: "SKU9",
      price: 22,
      comment: "n\nFamily: PLA",
      nozzleTempMin: 200,
      bedTempMax: 60,
      initialWeight: null,
      remainingWeight: null,
      archived: false,
    });
  });

  test("expands counted spools with unique IDs and warns", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([record({ newQuantity: 2, usedQuantity: 1, color: "#aabbcc" })]),
    );
    expect(result.spools.map((spool) => spool.sourceId)).toEqual([
      "R:new-1",
      "R:new-2",
      "R:used-1",
    ]);
    expect(result.spools[0]?.colors).toEqual(["AABBCC"]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("3 spools");
  });

  test("represents an out-of-stock entry as one archived spool", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([
        record({ newQuantity: 0, usedQuantity: 0 }),
        record({ id: "S", material: undefined }),
      ]),
    );
    expect(result.spools[0]).toMatchObject({ sourceId: "R", archived: true });
    expect(result.spools[1]).toMatchObject({
      sourceId: "S",
      archived: true,
      material: "PLA",
    });
  });

  test("reports duplicate and malformed entries and rejects non-lists", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([record({}), record({ brand: "Dup" }), { brand: "x" }, 5]),
    );
    expect(result.spools).toHaveLength(1);
    expect(result.warnings).toHaveLength(3);
    expect(() => loadSpoolKeepJson("nope")).toThrow("not valid JSON");
    expect(() => loadSpoolKeepJson("{}")).toThrow("SpoolKeep backup");
  });
});

describe("SpoolKeep family, condition and fractional quantities", () => {
  test("keeps family beside exactType and marks new versus used", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([
        record({
          exactType: "PLA+",
          note: "n",
          newQuantity: 1,
          usedQuantity: 1,
        }),
        record({ id: "S", exactType: "PLA", usedQuantity: 1 }),
        record({ id: "T" }),
      ]),
    );
    expect(result.spools.map((spool) => spool.comment)).toEqual([
      "n\nFamily: PLA",
      "n\nFamily: PLA",
      null,
      null,
    ]);
    expect(result.spools.map((spool) => spool.sourceId)).toEqual(["R:new-1", "R:used-1", "S", "T"]);
  });

  test("warns when a fractional quantity is floored", () => {
    const result = loadSpoolKeepJson(
      JSON.stringify([record({ newQuantity: 1.5, usedQuantity: 0.5 })]),
    );
    expect(result.spools).toHaveLength(1);
    expect(result.warnings).toEqual([
      "Creality blue: new quantity 1.5 is fractional; loaded as 1.",
      "Creality blue: used quantity 0.5 is fractional; loaded as 0.",
    ]);
  });
});

describe("loadSpoolKeepJson limits and BOM", () => {
  test("rejects a huge quantity before expanding it", () => {
    for (const quantities of [{ newQuantity: 1e9 }, { newQuantity: 3000, usedQuantity: 3000 }])
      expect(() => loadSpoolKeepJson(JSON.stringify([record(quantities)]))).toThrow(
        "too many spools",
      );
    // The cap counts spools already loaded from earlier entries.
    expect(() =>
      loadSpoolKeepJson(
        JSON.stringify([
          record({ id: "A", newQuantity: 4999 }),
          record({ id: "B", newQuantity: 2 }),
        ]),
      ),
    ).toThrow("too many spools");
    expect(loadSpoolKeepJson(JSON.stringify([record({ newQuantity: 5000 })])).spools).toHaveLength(
      5000,
    );
  });

  test("reads a backup that starts with a byte order mark", () => {
    const result = loadSpoolKeepJson(`﻿${JSON.stringify([record({ newQuantity: 1 })])}`);
    expect(result.spools).toHaveLength(1);
  });
});

test("SpoolKeep generated ids never replace a real id that looks the same", () => {
  for (const order of [0, 1]) {
    const a = record({ id: "A", newQuantity: 2, usedQuantity: 0 });
    const b = record({ id: "A:new-1", newQuantity: 1, usedQuantity: 0 });
    const result = loadSpoolKeepJson(JSON.stringify(order ? [b, a] : [a, b]));
    const ids = result.spools.map((spool) => spool.sourceId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("A:new-1");
    expect(ids).toContain("A:new-2");
    expect(result.warnings.join(" ")).toContain("collides");
  }
});

test("malformed records do not reserve IDs for generated spools", () => {
  const result = loadSpoolKeepJson(
    JSON.stringify([
      record({ id: "A", newQuantity: 2 }),
      record({ id: "A:new-1", price: "invalid" }),
    ]),
  );
  expect(result.spools.map((spool) => spool.sourceId)).toEqual(["A:new-1", "A:new-2"]);
  expect(result.warnings.some((warning) => warning.includes("price"))).toBe(true);
  expect(result.warnings.some((warning) => warning.includes("collides"))).toBe(false);
});

describe("SpoolKeep colour field", () => {
  const colorsOf = (color: string) =>
    loadSpoolKeepJson(JSON.stringify([record({ color, newQuantity: 1, usedQuantity: 0 })]))
      .spools[0]!.colors;

  test("reads #rgb, #rrggbb and unprefixed hex with a digit", () => {
    expect(colorsOf("#f80")).toEqual(["FF8800"]);
    expect(colorsOf("#FF8800")).toEqual(["FF8800"]);
    expect(colorsOf("a1b2c3")).toEqual(["A1B2C3"]);
  });

  test("leaves colour words spelled with a-f letters as names", () => {
    for (const word of ["Decade", "Facade", "Beaded", "bad", "fab"])
      expect(colorsOf(word)).toEqual([]);
  });
});
