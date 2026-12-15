import { expect, test } from "bun:test";

import type { StockPoint } from "@spoolsync/core/workflow";

import {
  barWidth,
  chooseView,
  costViews,
  describeTrend,
  remainingViews,
  trendGeometry,
} from "./insights-charts";
import { spoolioInventory, testFormat } from "./insights-test-data";

const noDecisions: Parameters<typeof remainingViews>[1] = {
  confirmed: [],
  rejected: [],
};

test("bar widths are relative to the largest value and keep a sliver for small values", () => {
  expect(barWidth(500, 1000)).toBe(50);
  expect(barWidth(1, 10_000)).toBe(1.5);
  expect(barWidth(0, 1000)).toBe(0);
  expect(barWidth(10, 0)).toBe(0);
});

test("remaining views are offered only with at least two things to compare", async () => {
  const one = await spoolioInventory([
    {
      id: "a",
      type: "PLA",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 600,
    },
  ]);
  expect(remainingViews([one], noDecisions, testFormat)).toEqual([]);

  const two = await spoolioInventory([
    {
      id: "a",
      type: "PLA",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 600,
    },
    {
      id: "b",
      type: "PETG",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 200,
    },
  ]);
  const views = remainingViews([two], noDecisions, testFormat);
  // One service and one brand: only the material view compares two things.
  expect(views.map((view) => view.id)).toEqual(["material"]);
  const [material] = views;
  expect(material!.title).toBe("Remaining filament by material");
  expect(material!.bars.map((bar) => [bar.label, bar.widthPercent, bar.valueText])).toEqual([
    ["PLA", 100, "600 g"],
    ["PETG", (200 / 600) * 100, "200 g"],
  ]);
  expect(material!.bars[0]!.description).toBe(
    "PLA: 600 g remaining across 1 spool, 75% of the total",
  );
  expect(material!.table.headings).toEqual(["Material", "Spools", "Remaining (g)", "Share"]);
  expect(material!.table.rows[1]).toEqual(["PETG", "1", "200", "25%"]);
});

test("cost views list priced spools and say how many were left out", async () => {
  const inventory = await spoolioInventory([
    {
      id: "a",
      type: "PLA",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 600,
      price: 20,
    },
    {
      id: "b",
      type: "PETG",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 200,
    },
  ]);
  const views = costViews([inventory], noDecisions, testFormat);
  expect(views.map((view) => view.id)).toEqual(["service", "material", "vendor"]);
  expect(views[0]!.bars[0]!.valueText).toBe("$20.00");
  expect(views[0]!.subtitle).toContain("1 spool of 2 without a price or full weight is left out.");

  const unpriced = await spoolioInventory([{ id: "c", type: "PLA", weightTotal: 1000 }]);
  expect(costViews([unpriced], noDecisions, testFormat)).toEqual([]);
});

test("the remembered view is used only while it is still offered", async () => {
  const inventory = await spoolioInventory([
    {
      id: "a",
      type: "PLA",
      brand: "Acme",
      weightTotal: 1000,
      weightRemaining: 600,
    },
    {
      id: "b",
      type: "PETG",
      brand: "Other",
      weightTotal: 1000,
      weightRemaining: 200,
    },
  ]);
  const views = remainingViews([inventory], noDecisions, testFormat);
  expect(chooseView(views, "brand")?.id).toBe("brand");
  expect(chooseView(views, "service")?.id).toBe("material");
  expect(chooseView([], null)).toBeUndefined();
});

test("trend text and geometry use a zero-based scale", () => {
  const points: StockPoint[] = [
    { at: "2026-01-01T00:00:00.000Z", totalGrams: 1000, spoolCount: 2 },
    { at: "2026-01-11T00:00:00.000Z", totalGrams: 700, spoolCount: 2 },
  ];
  expect(describeTrend(points.slice(0, 1), testFormat)).toBe("1000 g remaining when last loaded.");
  expect(describeTrend(points, testFormat)).toMatch(/^700 g remaining now\. Down 300 g since /);
  expect(describeTrend([], testFormat)).toBe("");

  const geometry = trendGeometry(points, 600, 210, {
    left: 50,
    right: 10,
    top: 10,
    bottom: 30,
  });
  expect(geometry.points.map(({ x, y }) => [x, y])).toEqual([
    [50, 10],
    [590, 61],
  ]);
  expect(geometry.path).toBe("M50 10L590 61");
  expect(geometry.ticks.map((tick) => [tick.grams, tick.y])).toEqual([
    [0, 180],
    [500, 95],
    [1000, 10],
  ]);
});

test("remaining filament can be grouped by storage location", async () => {
  const inventory = await spoolioInventory([
    { id: "a", type: "PLA", brand: "Acme", weightTotal: 1000, weightRemaining: 600 },
    { id: "b", type: "PLA", brand: "Acme", weightTotal: 1000, weightRemaining: 200 },
  ]);
  inventory.spools[0]!.location = "Shelf A";
  inventory.spools[1]!.location = "Dry box";

  const views = remainingViews([inventory], noDecisions, testFormat);

  expect(views.map((view) => view.id)).toEqual(["location"]);
  expect(views[0]!.title).toBe("Remaining filament by location");
  expect(views[0]!.bars.map((bar) => bar.label)).toEqual(["Shelf A", "Dry box"]);
});
