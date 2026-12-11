import { expect, test } from "bun:test";

import { makeSpool } from "@spoolsync/core/core/testing";

import { EMPTY_VIEW } from "~/lib/saved-views";

import {
  inventoryView,
  linkedSummary,
  nextSort,
  sortSpools,
  swatchBackground,
  type InventoryFilters,
} from "./inventory-table";

const spools = [
  makeSpool("spoolman", "1", {
    vendor: "Polymaker",
    material: "PLA",
    name: "Blue",
    remainingWeight: 900,
  }),
  makeSpool("spoolio", "b", {
    vendor: "Prusament",
    material: "PETG",
    name: "Orange",
    remainingWeight: 50,
  }),
  makeSpool("spoolio", "c", {
    vendor: null,
    material: "PLA+",
    name: "Grey",
    remainingWeight: null,
  }),
];

const baseFilters: InventoryFilters = {
  search: "",
  source: "",
  issue: undefined,
  lowOnly: false,
  isLow: () => false,
  view: EMPTY_VIEW,
};

test("sorting cycles ascending, descending, then loaded order", () => {
  const asc = nextSort(null, "name");
  expect(asc).toEqual({ key: "name", direction: "asc" });
  const desc = nextSort(asc, "name");
  expect(desc).toEqual({ key: "name", direction: "desc" });
  expect(nextSort(desc, "name")).toBeNull();
  expect(nextSort(desc, "vendor")).toEqual({ key: "vendor", direction: "asc" });
});

test("empty values sort last in either direction", () => {
  const up = sortSpools(spools, { key: "remaining", direction: "asc" }).map((s) => s.name);
  const down = sortSpools(spools, { key: "remaining", direction: "desc" }).map((s) => s.name);
  expect(up).toEqual(["Orange", "Blue", "Grey"]);
  expect(down).toEqual(["Blue", "Orange", "Grey"]);
  expect(sortSpools(spools, null)).not.toBe(spools);
});

test("the view combines search, source, low stock, material and weight range", () => {
  const names = (filters: Partial<InventoryFilters>) =>
    inventoryView(spools, { ...baseFilters, ...filters }).spools.map((s) => s.name);
  expect(names({ search: "ORANGE" })).toEqual(["Orange"]);
  expect(names({ source: "spoolman" })).toEqual(["Blue"]);
  expect(names({ lowOnly: true, isLow: (s) => s.name === "Orange" })).toEqual(["Orange"]);
  expect(names({ view: { ...EMPTY_VIEW, material: "pla" } })).toEqual(["Blue", "Grey"]);
  expect(names({ view: { ...EMPTY_VIEW, minGrams: 100 } })).toEqual(["Blue"]);
  expect(names({ issue: "missing-vendor" })).toEqual(["Grey"]);
});

test("grouping orders sections by name and keeps the table order flat", () => {
  const view = inventoryView(spools, {
    ...baseFilters,
    view: {
      ...EMPTY_VIEW,
      group: "vendor",
      sort: { key: "name", direction: "asc" },
    },
  });
  expect(view.sections.map((section) => section.label)).toEqual([
    "Polymaker",
    "Prusament",
    "No brand",
  ]);
  expect(view.spools.map((s) => s.name)).toEqual(["Blue", "Orange", "Grey"]);
});

test("linked ids skip the spool's own service", () => {
  expect(linkedSummary(makeSpool("spoolman", "4"))).toBe("—");
  expect(
    linkedSummary(
      makeSpool("spoolio", "x", {
        crossIds: { spoolmanId: 4, tigertagUid: "0A1B" },
      }),
    ),
  ).toBe("Spoolman #4, TigerTag 0A1B");
});

test("swatches use one color or a conic gradient", () => {
  expect(swatchBackground([])).toBeUndefined();
  expect(swatchBackground(["FF0000"])).toBe("#FF0000");
  expect(swatchBackground(["FF0000", "00FF00"])).toBe(
    "conic-gradient(#FF0000 0deg 180deg, #00FF00 180deg 360deg)",
  );
});
