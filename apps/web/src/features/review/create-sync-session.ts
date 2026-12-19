import { SOURCE_IDS, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
import { SyncSession } from "@spoolsync/core/workflow";

import { readLoadResult } from "../sources/inventory-storage";
import { syncHistoryDraft } from "../sync-history/history-draft";
import { loadBulkEdits, saveBulkEdits } from "./bulk-edit-storage";
import {
  loadMatchDecisions,
  loadResolutions,
  saveMatchDecisions,
  saveResolutions,
} from "./match-decision-storage";

export function readLoadedInventories(): Map<SourceId, LoadResult> {
  return new Map(
    SOURCE_IDS.flatMap((source) => {
      const inventory = readLoadResult(source);
      return inventory ? [[source, inventory] as const] : [];
    }),
  );
}

export function createSyncSession(loaded?: Map<SourceId, LoadResult>): SyncSession {
  const session = new SyncSession(
    loaded ?? readLoadedInventories(),
    loadMatchDecisions(),
    loadResolutions(),
    {
      saveMatchDecisions,
      saveResolutions,
      saveBulkEdits,
      ...(loaded ? {} : { history: syncHistoryDraft }),
    },
    loadBulkEdits(),
  );
  session.recompute();
  return session;
}

/** A temporary workspace for applying changes against a subset of the loaded inventory. */
export function createIsolatedSyncSession(loaded: Map<SourceId, LoadResult>): SyncSession {
  const session = new SyncSession(loaded, { confirmed: [], rejected: [] }, new Map(), {
    saveMatchDecisions() {},
    saveResolutions() {},
  });
  session.recompute();
  return session;
}
