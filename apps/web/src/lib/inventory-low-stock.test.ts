import { expect, test } from "bun:test";

import { EMPTY_LOW_STOCK_OVERRIDES } from "@spoolsync/core/core/stock";
import { makeSpool } from "@spoolsync/core/core/testing";

import {
  normalizedNames,
  percentChoices,
  ruleEntries,
  scopeChoices,
  withOverride,
} from "./inventory-low-stock";

const spools = [
  makeSpool("spoolman", "1", { vendor: "Polymaker ", material: "PLA" }),
  makeSpool("spoolio", "a", { vendor: "polymaker", material: "PETG" }),
  makeSpool("spoolio", "b", { vendor: null, material: "pla" }),
];

test("a saved percentage outside the listed choices is still offered", () => {
  expect(percentChoices([10, 20], 20)).toEqual([10, 20]);
  expect(percentChoices([10, 20], 12)).toEqual([10, 12, 20]);
  expect(percentChoices([10, 20], null)).toEqual([10, 20]);
});

test("brand and material names merge by rule key in first-seen casing", () => {
  expect(normalizedNames(spools, "vendor")).toEqual([["polymaker", "Polymaker"]]);
  expect(normalizedNames(spools, "material")).toEqual([
    ["petg", "PETG"],
    ["pla", "PLA"],
  ]);
  expect(scopeChoices(spools, "spools").map(([value]) => value)).toContain("spoolman:1");
});

test("rules are added, labelled and removed without changing the input", () => {
  const added = withOverride(EMPTY_LOW_STOCK_OVERRIDES, "materials", "pla", 30);
  expect(EMPTY_LOW_STOCK_OVERRIDES.materials).toEqual({});
  const both = withOverride(added, "brands", "polymaker", 10);
  expect(ruleEntries(both, spools)).toEqual([
    { scope: "brands", key: "polymaker", label: "Polymaker", percent: 10 },
    { scope: "materials", key: "pla", label: "PLA", percent: 30 },
  ]);
  expect(withOverride(both, "materials", "pla", null).materials).toEqual({});
});
