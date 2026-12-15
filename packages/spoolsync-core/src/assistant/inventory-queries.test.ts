import { expect, test } from "bun:test";

import { DEFAULT_LOW_STOCK } from "../core/stock";
import { clampLimit, listSpoolsAnswer } from "./inventory-queries";

test("clampLimit falls back for unusable values and caps large ones", () => {
  expect(clampLimit(undefined, 30, 100)).toBe(30);
  expect(clampLimit("abc", 30, 100)).toBe(30);
  expect(clampLimit(-5, 30, 100)).toBe(30);
  expect(clampLimit(7.9, 30, 100)).toBe(7);
  expect(clampLimit(500, 30, 100)).toBe(100);
});

test("listSpoolsAnswer on no inventories returns an empty page", () => {
  expect(listSpoolsAnswer([], { query: "pla" }, DEFAULT_LOW_STOCK)).toEqual({
    totalMatched: 0,
    returned: 0,
    spools: [],
  });
});
