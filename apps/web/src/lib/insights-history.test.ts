import { expect, test } from "bun:test";

import type { SourceId } from "@spoolsync/core/core/model";
import type { StockPoint, VisitSummary } from "@spoolsync/core/workflow";

import type { InventorySnapshot } from "~/lib/browser/storage";

import { reconcileHistory, type InsightsHistoryStorage } from "./insights-history";
import { spoolioInventory } from "./insights-test-data";

function memoryStorage() {
  const snapshots = new Map<SourceId, InventorySnapshot>();
  let visits: Partial<Record<SourceId, VisitSummary>> = {};
  const points: Array<[SourceId, StockPoint]> = [];
  let visitWrites = 0;
  const storage: InsightsHistoryStorage = {
    readSnapshot: (source) => snapshots.get(source) ?? null,
    saveSnapshot: (source, snapshot) => {
      snapshots.set(source, snapshot);
      return true;
    },
    readVisits: () => visits,
    writeVisits: (next) => {
      visitWrites++;
      visits = Object.fromEntries(next.map((visit) => [visit.source, visit]));
      return true;
    },
    recordStockPoint: (source, point) => {
      points.push([source, point]);
    },
    isSample: (inventory) => inventory.spools.some((spool) => spool.sourceId.startsWith("sample-")),
  };
  return { storage, snapshots, points, writes: () => visitWrites };
}

test("a first file is remembered, and a later file is compared with it", async () => {
  const memory = memoryStorage();
  const first = await spoolioInventory(
    [
      { id: "a", type: "PLA", weightTotal: 1000, weightRemaining: 800 },
      { id: "b", type: "PLA", weightTotal: 1000, weightRemaining: 500 },
    ],
    "2026-01-01T00:00:00.000Z",
  );
  const initial = reconcileHistory([first], memory.storage);
  expect(initial.visits).toEqual([]);
  expect(initial.files).toEqual([{ source: "spoolio", state: "first" }]);
  expect(memory.points).toHaveLength(1);
  expect(memory.points[0]![1]).toEqual({
    at: first.loadedAt,
    totalGrams: 1300,
    spoolCount: 2,
  });

  // Drawing again for the same file compares nothing new.
  expect(reconcileHistory([first], memory.storage).files).toEqual([
    { source: "spoolio", state: "remembered" },
  ]);

  const second = await spoolioInventory(
    [
      { id: "a", type: "PLA", weightTotal: 1000, weightRemaining: 650 },
      { id: "c", type: "PETG", weightTotal: 1000, weightRemaining: 1000 },
    ],
    "2026-01-05T00:00:00.000Z",
  );
  const later = reconcileHistory([second], memory.storage);
  expect(later.files).toEqual([{ source: "spoolio", state: "compared" }]);
  const [visit] = later.visits;
  expect(visit!.since).toBe(first.loadedAt);
  expect(visit!.counts).toEqual({ added: 1, removed: 1, drops: 1, gains: 0 });
  expect(visit!.usedGrams).toBe(150);
  expect(memory.snapshots.get("spoolio")!.savedAt).toBe(second.loadedAt);

  // The stored comparison survives a redraw, and is not written again.
  const writes = memory.writes();
  expect(reconcileHistory([second], memory.storage).visits).toEqual(later.visits);
  expect(memory.writes()).toBe(writes);
});

test("sample and API inventories are never compared, and samples are not recorded", async () => {
  const memory = memoryStorage();
  const sample = await spoolioInventory([{ id: "sample-1", type: "PLA", weightRemaining: 100 }]);
  expect(reconcileHistory([sample], memory.storage)).toEqual({
    visits: [],
    files: [],
  });
  expect(memory.points).toEqual([]);

  const api = {
    ...(await spoolioInventory([{ id: "x", type: "PLA", weightRemaining: 100 }])),
    origin: "api" as const,
  };
  expect(reconcileHistory([api], memory.storage).files).toEqual([]);
  expect(memory.snapshots.size).toBe(0);
  expect(memory.points).toHaveLength(1);
});

test("an inventory older than the remembered snapshot is not compared backwards", async () => {
  const memory = memoryStorage();
  memory.snapshots.set("spoolio", {
    savedAt: "2026-02-01T00:00:00.000Z",
    spools: [["a", 10, null]],
  });
  const older = await spoolioInventory(
    [{ id: "a", weightRemaining: 900 }],
    "2026-01-01T00:00:00.000Z",
  );
  expect(reconcileHistory([older], memory.storage)).toEqual({
    visits: [],
    files: [{ source: "spoolio", state: "remembered" }],
  });
  expect(memory.snapshots.get("spoolio")!.savedAt).toBe("2026-02-01T00:00:00.000Z");
});
