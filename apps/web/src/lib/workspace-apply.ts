import { SOURCE_LABELS } from "@spoolsync/core/core/model";
import { exportInventory } from "@spoolsync/core/workflow";

import { clearLoadResult, saveLoadResult } from "~/lib/browser/storage";
import { invalidateApiInventory } from "~/lib/browser/storage/invalidate";
import { recordSyncHistory } from "~/lib/browser/storage/sync-history";
import { ApplyController, type WriteDetails } from "~/scripts/sync/apply-controller";
import { createApplyServices } from "~/scripts/sync/apply-services";
import { DownloadController } from "~/scripts/sync/download-controller";
import { download } from "~/scripts/sync/presentation";
import { rollbackHook } from "~/scripts/sync/rollback-view";
import type { SyncSession } from "~/scripts/sync/session";

import { tr } from "./i18n";
import { withWorkspaceRollback } from "./write-history";

export function createWorkspaceDownload(): DownloadController {
  return new DownloadController({
    exportInventory,
    download,
    record: recordSyncHistory,
    today: () => new Date().toISOString().slice(0, 10),
    presentation: (source) => ({
      prefix: `${source}-spoolsync`,
      describe: (result) => ({
        title: tr("app.apply.downloaded", { service: SOURCE_LABELS[source] }),
        detail: tr("app.apply.downloadedDetail", {
          updated: result.updated,
          created: result.created,
        }),
      }),
    }),
  });
}

export function createWorkspaceApply(
  session: SyncSession,
  onApplied: () => void,
  confirm?: (message: string, details: WriteDetails) => boolean | Promise<boolean>,
  beforeWrite?: () => void,
  /** Saves a rollback file even when the preference is off. */
  alwaysRollback = false,
): ApplyController {
  return new ApplyController(
    createApplyServices(),
    {
      loaded: session.loaded,
      onApplied() {
        session.recompute();
        onApplied();
      },
      invalidate: invalidateApiInventory,
    },
    (inventory) => {
      if (!saveLoadResult(inventory)) {
        clearLoadResult(inventory.source);
        invalidateApiInventory(inventory.source);
        const label = SOURCE_LABELS[inventory.source];
        throw new Error(tr("app.apply.notStored", { service: label }));
      }
    },
    confirm,
    recordSyncHistory,
    {
      ...rollbackHook,
      ...(alwaysRollback ? { enabled: () => true } : {}),
      historyRecord: withWorkspaceRollback,
    },
    beforeWrite,
  );
}
