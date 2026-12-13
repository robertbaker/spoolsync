import { beforeEach, expect, test } from "bun:test";

import type { LoadResult } from "@spoolsync/core/core/model";
import { makeSpool } from "@spoolsync/core/core/testing";
import { SyncSession } from "@spoolsync/core/workflow";

import { clearSyncHistoryDraft, syncHistoryDraft } from "./sync-history-draft";

beforeEach(() => clearSyncHistoryDraft());

test("restores a Sync decision history only for the same inventory snapshots", () => {
  const inventory: LoadResult = {
    source: "spoolman",
    origin: "api",
    connectionId: "https://spoolman.example",
    loadedAt: "2026-12-11T00:00:00Z",
    spools: [],
    warnings: [],
  };
  const loaded = new Map([["spoolman" as const, inventory]]);
  const persistence = { saveResolutions() {}, saveMatchDecisions() {}, history: syncHistoryDraft };
  const create = () => {
    const state = new SyncSession(loaded, { confirmed: [], rejected: [] }, new Map(), persistence);
    state.recompute();
    return state;
  };
  const first = create();
  first.checkpoint("first choice");
  first.checkpoint("second choice");
  expect(first.undo()).toBe("second choice");
  const reopened = create();
  expect(reopened.undoLabel()).toBe("first choice");
  expect(reopened.redoLabel()).toBe("second choice");
  expect(reopened.redo()).toBe("second choice");
  loaded.set("spoolman", { ...inventory, connectionId: "https://other.example" });
  reopened.recompute();
  expect(reopened.undoLabel()).toBeNull();
  expect(reopened.redoLabel()).toBeNull();
});

test("previews a jump without saving and preserves the timeline after returning several steps", () => {
  const inventory: LoadResult = {
    source: "spoolman",
    spools: [makeSpool("spoolman", "41", { name: "Blue PLA" })],
    loadedAt: "2026-12-11T00:00:00Z",
    warnings: [],
  };
  const loaded = new Map([["spoolman" as const, inventory]]);
  let decisionSaves = 0;
  const persistence = {
    history: syncHistoryDraft,
    saveResolutions() {},
    saveMatchDecisions() {
      decisionSaves++;
    },
  };
  const create = () => {
    const state = new SyncSession(loaded, { confirmed: [], rejected: [] }, new Map(), persistence);
    state.recompute();
    return state;
  };
  const state = create();
  const group = state.match.groups[0]!.id;
  state.applyBulkEdit([group], { location: "Shelf A" }, "first shelf");
  state.applyBulkEdit([group], { location: "Shelf B" }, "second shelf");
  state.applyBulkEdit([group], { location: "Shelf C" }, "third shelf");
  expect(state.previewHistory(0)).toEqual([
    expect.objectContaining({ kind: "edit", field: "location", from: "Shelf C", to: undefined }),
  ]);
  expect(state.compareHistory(1, 2)).toEqual([
    expect.objectContaining({ kind: "edit", field: "location", from: "Shelf A", to: "Shelf B" }),
  ]);
  expect(state.compareHistory(2, 1)).toEqual([
    expect.objectContaining({ kind: "edit", field: "location", from: "Shelf B", to: "Shelf A" }),
  ]);
  expect(state.compareHistory(2, 2)).toEqual([]);
  expect(state.compareHistory(2, 4)).toBeUndefined();
  expect(state.undoLabel()).toBe("third shelf");
  expect(decisionSaves).toBe(0);
  expect(state.bulkEdits().get(group)?.location).toBe("Shelf C");
  expect(state.restoreHistoryPosition(0)).toBe(true);
  expect(decisionSaves).toBe(1);
  expect(state.bulkEdits().get(group)).toBeUndefined();
  const reopened = create();
  expect(reopened.historyTimeline().map(({ label, current }) => [label, current])).toEqual([
    ["", true],
    ["first shelf", false],
    ["second shelf", false],
    ["third shelf", false],
  ]);
  expect(reopened.compareHistory(1, 3)).toEqual([
    expect.objectContaining({ kind: "edit", field: "location", from: "Shelf A", to: "Shelf C" }),
  ]);
  expect(reopened.undoLabel()).toBeNull();
  expect(reopened.restoreHistoryPosition(3)).toBe(true);
  expect(reopened.bulkEdits().get(group)?.location).toBe("Shelf C");
  expect(reopened.undo()).toBe("third shelf");
  expect(reopened.bulkEdits().get(group)?.location).toBe("Shelf B");
});
