import { SOURCE_IDS, type LoadResult, type SourceId } from "@spoolsync/core/core/model";

import {
  loadMatchDecisions,
  loadResolutions,
  readLoadResult,
  saveMatchDecisions,
  saveResolutions,
} from "./browser/storage";
import { loadBulkEdits, saveBulkEdits } from "./browser/storage/bulk-edits";
import { syncHistoryDraft } from "./sync-history-draft";
import { SyncSession } from "./sync/session";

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
