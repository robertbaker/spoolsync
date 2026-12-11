import { expect, test } from "bun:test";

import {
  buildInsights,
  factorLabel,
  factorTarget,
  filterChips,
  gradeLabel,
  healthScore,
  spoolsFor,
  watchlistRows,
} from "./insights-panels";
import { spoolioInventory } from "./insights-test-data";

const storage = (watched: string[] = [], different: string[] = []) => ({
  readWatchlist: () => watched,
  readDifferentPairs: () => new Set(different),
});

async function inventory() {
  return spoolioInventory([
    {
      id: "1",
      type: "PLA",
      brand: "Acme",
      colorName: "Red",
      weightTotal: 1000,
      weightRemaining: 500,
      price: 20,
    },
    {
      id: "2",
      type: "PLA",
      brand: "Acme",
      colorName: "Red",
      weightTotal: 1000,
      weightRemaining: 500,
      price: 20,
    },
    { id: "3", type: "PETG", weightTotal: 1000 },
  ]);
}

test("chips count each narrowing; health checks link to the Inventory screen", async () => {
  const loaded = [await inventory()];
  const insights = buildInsights(loaded, storage(["spoolio:3", "spoolio:gone"]));
  const chips = filterChips(insights);
  const byId = new Map(chips.map((chip) => [chip.id, chip]));
  expect(byId.get("watched")?.count).toBe(1);
  expect(byId.get("missing-price")?.count).toBe(1);
  expect(byId.get("missing-weight")).toEqual({
    id: "missing-weight",
    label: "No remaining weight",
    count: 1,
    href: "#/inventory?issue=missing-weight",
  });
  expect(chips.every((chip) => chip.count > 0)).toBe(true);
  expect(spoolsFor(insights, loaded, "missing-price").map((spool) => spool.sourceId)).toEqual([
    "3",
  ]);
  // Listing a filter leaves the model's own filter alone.
  expect(insights.activeFilter).toBeNull();
});

test("duplicates honour pairs the person said are different", async () => {
  const loaded = [await inventory()];
  const found = buildInsights(loaded, storage());
  expect(found.duplicates).toHaveLength(1);
  expect(spoolsFor(found, loaded, "duplicates").map((spool) => spool.sourceId)).toEqual(["1", "2"]);
});

test("the health score and its factors are labelled and linked", async () => {
  const insights = buildInsights([await inventory()], storage());
  const score = healthScore(insights, 0);
  expect(score.score).toBeLessThan(100);
  expect(score.grade).not.toBeNull();
  expect(gradeLabel("excellent")).toBe("Excellent");
  expect(factorLabel("missing-price")).toBe("No price");
  expect(factorTarget("missing-weight")).toEqual({
    href: "#/inventory?issue=missing-weight",
  });
  expect(factorTarget("duplicates")).toEqual({ filter: "duplicates" });
  expect(factorTarget("missing-price")).toEqual({ filter: "missing-price" });
  expect(factorTarget("cleanup")).toEqual({ href: "#/tools" });
});

test("the watchlist lists loaded pins with their latest drop and counts the rest", async () => {
  const loaded = [await inventory()];
  const insights = buildInsights(loaded, storage(["spoolio:2", "spoolio:missing"]));
  const drop = { id: "2", name: null, before: 700, after: 500, delta: -200 };
  const { rows, absent } = watchlistRows(insights, loaded, [
    {
      source: "spoolio",
      since: "2026-01-01T00:00:00.000Z",
      loadedAt: loaded[0]!.loadedAt,
      added: [],
      removed: [],
      drops: [drop],
      gains: [],
      counts: { added: 0, removed: 0, drops: 1, gains: 0 },
      unchanged: 2,
      usedGrams: 200,
      refilledGrams: 0,
      netGrams: -200,
    },
  ]);
  expect(rows.map((row) => [row.key, row.drop?.delta ?? null])).toEqual([["spoolio:2", -200]]);
  expect(absent).toBe(1);
});
