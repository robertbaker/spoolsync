import { beforeEach, expect, test } from "bun:test";

import type { LoadResult } from "@spoolsync/core/core/model";
import { lowStockRule } from "@spoolsync/core/core/stock";
import { makeSpool } from "@spoolsync/core/core/testing";

import {
  LABEL_OPTIONS_KEY,
  patchLabelOptions,
  readLabelOptions,
  sanitizeLabelOptions,
  saveLabelOptions,
  workshopLabelSpools,
} from "./label-options";

beforeEach(() => localStorage.clear());

const full = makeSpool("spoolman", "1", { remainingWeight: 900 });
const low = makeSpool("spoolman", "2", { remainingWeight: 100 });
const inventories: LoadResult[] = [
  { source: "spoolman", spools: [full, low], warnings: [], loadedAt: "2026-12-11T12:00:00.000Z" },
];
const context = {
  chosen: null,
  rule: lowStockRule(20),
  decisions: { confirmed: [], rejected: [] },
};

test("label options fall back to defaults for unknown values", () => {
  expect(sanitizeLabelOptions({ preset: "huge", selection: "filtered", oncePerSpool: 0 })).toEqual({
    preset: "standard",
    selection: "all",
    oncePerSpool: true,
  });
  expect(sanitizeLabelOptions(null).selection).toBe("all");
  localStorage.setItem(LABEL_OPTIONS_KEY, "{broken");
  expect(readLabelOptions().preset).toBe("standard");
  expect(saveLabelOptions({ preset: "large", selection: "low", oncePerSpool: false })).toBe(true);
  expect(readLabelOptions()).toEqual({ preset: "large", selection: "low", oncePerSpool: false });
});

test("the Workshop labels all spools, low ones, or only the chosen one", () => {
  const options = { preset: "standard", oncePerSpool: false } as const;
  expect(workshopLabelSpools(inventories, { ...options, selection: "all" }, context)).toEqual([
    full,
    low,
  ]);
  expect(workshopLabelSpools(inventories, { ...options, selection: "low" }, context)).toEqual([
    low,
  ]);
  expect(workshopLabelSpools(inventories, { ...options, selection: "chosen" }, context)).toEqual(
    [],
  );
  expect(
    workshopLabelSpools(
      inventories,
      { ...options, selection: "chosen" },
      { ...context, chosen: full },
    ),
  ).toEqual([full]);
});

test("changing one label option keeps a selection the Workshop cannot show", () => {
  localStorage.setItem(
    LABEL_OPTIONS_KEY,
    JSON.stringify({ preset: "small", selection: "filtered" }),
  );
  patchLabelOptions({ oncePerSpool: false });
  expect(JSON.parse(localStorage.getItem(LABEL_OPTIONS_KEY)!)).toEqual({
    preset: "small",
    selection: "filtered",
    oncePerSpool: false,
  });
});
