import { beforeEach, expect, test } from "bun:test";

import type { LoadResult } from "@spoolsync/core/core/model";
import { makeSpool } from "@spoolsync/core/core/testing";

import { loadBulkEdits, saveBulkEdits } from "./bulk-edit-storage";
import { createIsolatedSyncSession } from "./create-sync-session";
import { loadResolutions, saveResolutions } from "./match-decision-storage";

beforeEach(() => sessionStorage.clear());

test("opening and refreshing an isolated rollback target preserves the saved Sync draft", () => {
  const inventory: LoadResult = {
    source: "spoolman",
    loadedAt: "2026-01-01T00:00:00Z",
    spools: [makeSpool("spoolman", "1")],
    warnings: [],
  };
  const draftGroup = "spoolio:linked+spoolman:1";
  const resolutions = new Map([[draftGroup, { values: { remainingWeight: 350 }, createIn: [] }]]);
  const edits = new Map([[draftGroup, { location: "Shelf B" }]]);
  saveResolutions(resolutions);
  saveBulkEdits(edits);

  const restore = createIsolatedSyncSession(new Map([["spoolman", inventory]]));
  expect(loadResolutions()).toEqual(resolutions);
  expect(loadBulkEdits()).toEqual(edits);

  restore.loaded.set("spoolman", { ...inventory, loadedAt: "2026-01-01T00:01:00Z" });
  restore.recompute();
  expect(loadResolutions()).toEqual(resolutions);
  expect(loadBulkEdits()).toEqual(edits);
});
