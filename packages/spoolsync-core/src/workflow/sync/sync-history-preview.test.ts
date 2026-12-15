import { expect, test } from "bun:test";

import { groupKey, pairKey, recordKey } from "../../core/match";
import { makeSpool } from "../../core/testing";
import type { SyncHistoryEntry } from "./sync-history";
import { compareSyncHistory, filterSyncHistoryChanges } from "./sync-history-preview";

test("finds either spool's history rows and combines search with the selected change type", () => {
  const left = makeSpool("spoolman", "41", {
    vendor: "North",
    name: "Midnight",
  });
  const right = makeSpool("spoolio", "42", {
    vendor: "South",
    name: "Sunrise",
  });
  const pair = pairKey(recordKey(left), recordKey(right));
  const id = groupKey([recordKey(left), recordKey(right)]);
  const before: SyncHistoryEntry = {
    label: "",
    decisions: { confirmed: [], rejected: [] },
    resolutions: new Map(),
    bulkEdits: new Map(),
    excluded: new Set(),
  };
  const changes = compareSyncHistory(
    before,
    {
      ...before,
      decisions: { confirmed: [pair], rejected: [] },
      resolutions: new Map([[id, { values: { location: "Shelf A" }, createIn: [] }]]),
      bulkEdits: new Map([[id, { location: "Shelf B" }]]),
    },
    [left, right],
    [{ id, members: { spoolman: left, spoolio: right }, status: "linked" }],
  );

  expect(filterSyncHistoryChanges(changes, "  SUNRISE ", "all").map(({ kind }) => kind)).toEqual([
    "match",
    "field",
    "edit",
  ]);
  expect(filterSyncHistoryChanges(changes, "#42", "match").map(({ kind }) => kind)).toEqual([
    "match",
  ]);
  expect(filterSyncHistoryChanges(changes, "south", "field").map(({ kind }) => kind)).toEqual([
    "field",
  ]);
  expect(filterSyncHistoryChanges(changes, "#4", "all")).toEqual([]);
  expect(filterSyncHistoryChanges(changes, "Shelf A", "field")).toEqual([]);
});
