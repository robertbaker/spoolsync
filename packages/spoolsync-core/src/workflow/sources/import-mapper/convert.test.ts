import { describe, expect, test } from "bun:test";

import { convertToSpoolmanCsv, parseSourceTable } from "./convert";

const convert = (text: string, mapping: Record<string, string>, weightUnit: "g" | "kg" = "g") =>
  convertToSpoolmanCsv(parseSourceTable(text), mapping as never, {
    weightUnit,
  });

describe("convertToSpoolmanCsv", () => {
  test("reads 1,250 as 1.25 kg, not 1250 kg", () => {
    const text = 'brand,w\nPrusa,"1,250"\n';
    const row = convert(text, { vendor: "brand", initialWeight: "w" }, "kg").csv.split("\n")[1]!;
    expect(row.split(",")[2]).toBe("1250"); // grams
  });

  test("keeps 1,250 as a thousands group in grams", () => {
    const text = 'brand,w\nPrusa,"1,250"\n';
    const row = convert(text, { vendor: "brand", initialWeight: "w" }, "g").csv.split("\n")[1]!;
    expect(row.split(",")[2]).toBe("1250");
  });

  test("reads 2,500 in kilograms as 2.5 kg", () => {
    const text = 'brand,w\nPrusa,"2,500"\n';
    const row = convert(text, { vendor: "brand", initialWeight: "w" }, "kg").csv.split("\n")[1]!;
    expect(row.split(",")[2]).toBe("2500");
  });

  test("notes a used weight ignored beside a remaining weight", () => {
    const result = convert("brand,w,rem,used\nPrusa,1000,500,100\n", {
      vendor: "brand",
      initialWeight: "w",
      remainingWeight: "rem",
      usedWeight: "used",
    });
    expect(result.changed.map((note) => note.reason)).toContain(
      "used weight ignored because remaining weight is also mapped and takes precedence.",
    );
  });

  test("names a vendor by its first spelling", () => {
    const { csv } = convert("brand\nPrusa\nprusa\n", { vendor: "brand" });
    const rows = csv.trim().split("\n").slice(1);
    expect(rows.every((row) => row.includes(",1,Prusa,"))).toBe(true);
  });

  test("notes cells beyond the header", () => {
    const result = convert("brand,w\nPrusa,1000,extra\nBambu,900\n", {
      vendor: "brand",
      initialWeight: "w",
    });
    expect(result.changed).toEqual([
      expect.objectContaining({
        row: 1,
        reason: expect.stringContaining("extra cells"),
      }),
    ]);
  });
});
