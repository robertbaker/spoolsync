import { SOURCE_LABELS } from "@spoolsync/core/core/model";
import { exportInventory } from "@spoolsync/core/workflow";
import type { SyncSession } from "@spoolsync/core/workflow";
import { localDay } from "@spoolsync/web-shared/i18n";

import { download } from "../../browser/file-download";
import { tr } from "../../i18n";
import { invalidateApiInventory } from "../sources/invalidate-inventory";
import {
  clearLoadResult,
  saveLoadResult,
  storedInventoryVersion,
} from "../sources/inventory-storage";
import { recordSyncHistory } from "../sync-history/history-storage";
import { rollbackHook } from "../sync-history/rollback-hook";
import { withWorkspaceRollback } from "../sync-history/write-history";
import { ApplyController, type WriteDetails } from "./apply-controller";
import { createApplyServices } from "./apply-services";
import { DownloadController } from "./download-controller";

export function createWorkspaceDownload(): DownloadController {
  return new DownloadController({
    exportInventory,
    download,
    record: recordSyncHistory,
    today: () => localDay(),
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
      storedInventoryVersion,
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
