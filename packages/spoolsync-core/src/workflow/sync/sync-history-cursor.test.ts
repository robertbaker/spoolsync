import { describe, expect, test } from "bun:test";

import { syncHistoryLimit, type SyncHistoryEntry } from "./sync-history";
import { SyncHistoryCursor } from "./sync-history-cursor";

const entry = (label: string): SyncHistoryEntry => ({
  label,
  resolutions: new Map(),
  decisions: { confirmed: [], rejected: [] },
  excluded: new Set(),
  bulkEdits: new Map(),
});

describe("sync history cursor", () => {
  test("moves between snapshots without discarding the intervening steps", () => {
    const cursor = new SyncHistoryCursor();
    cursor.checkpoint(entry("first"));
    cursor.checkpoint(entry("second"));
    expect(cursor.move(0, entry)?.label).toBe("first");
    expect(cursor.position).toBe(0);
    expect(cursor.redoLabel()).toBe("first");
    expect(cursor.move(2, entry)?.label).toBe("second");
    expect(cursor.undoLabel()).toBe("second");
    expect(cursor.timeline().map(({ label }) => label)).toEqual(["", "first", "second"]);
    expect(cursor.move(3, entry)).toBeUndefined();
    expect(cursor.position).toBe(2);
  });

  test("bounds checkpoints and drops redo after a new change", () => {
    const cursor = new SyncHistoryCursor();
    for (let index = 0; index <= syncHistoryLimit; index++) cursor.checkpoint(entry(`${index}`));
    expect(cursor.position).toBe(syncHistoryLimit);
    expect(cursor.undo(entry)?.label).toBe(`${syncHistoryLimit}`);
    cursor.checkpoint(entry("new"));
    expect(cursor.redoLabel()).toBeNull();
    expect(cursor.redo(entry)).toBeUndefined();
  });
});
