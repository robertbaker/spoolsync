import { expect, test } from "bun:test";

import { makeSpool } from "@spoolsync/core/core/testing";

import { combinedCsvFile, viewCsvFile, viewJsonFile } from "./inventory-export";

const now = new Date("2026-12-11T10:00:00Z");
const spools = [
  makeSpool("spoolio", "b", { name: "Bleu é", remainingWeight: 100 }),
  makeSpool("spoolman", "1", { name: "Second" }),
];

test("the view CSV starts with a byte-order mark and keeps table order", () => {
  const file = viewCsvFile(spools, now);
  expect(file.filename).toBe("spoolsync-view-2026-12-11.csv");
  expect(file.text.startsWith("\uFEFF")).toBe(true);
  const lines = file.text.slice(1).trim().split(/\r\n/);
  expect(lines[1]!.startsWith("Spoolio,b")).toBe(true);
  expect(lines[2]!.startsWith("Spoolman,1")).toBe(true);
});

test("the view JSON lists the common model", () => {
  const file = viewJsonFile(spools, now);
  expect(file.filename).toBe("spoolsync-view-2026-12-11.json");
  expect(JSON.parse(file.text).count).toBe(2);
});

test("download all covers every loaded inventory", () => {
  const file = combinedCsvFile(
    [
      {
        source: "spoolio",
        spools: [spools[0]!],
        warnings: [],
        loadedAt: now.toISOString(),
      },
      {
        source: "spoolman",
        spools: [spools[1]!],
        warnings: [],
        loadedAt: now.toISOString(),
      },
    ],
    now,
  );
  expect(file.filename).toBe("spoolsync-inventory-2026-12-11.csv");
  expect(file.text.startsWith("\uFEFF")).toBe(true);
  expect(file.text.trim().split(/\r\n/)).toHaveLength(3);
});
