import { clearLoadResult, saveLoadResult } from "~/lib/browser/storage";
import { invalidateApiInventory } from "~/lib/browser/storage/invalidate";
import { recordSyncHistory } from "~/lib/browser/storage/sync-history";
import { ApplyController, type WriteDetails } from "~/scripts/sync/apply-controller";
import { createApplyServices } from "~/scripts/sync/apply-services";
import { rollbackHook } from "~/scripts/sync/rollback-view";
import type { SyncSession } from "~/scripts/sync/session";

import { withWorkspaceRollback } from "./write-history";

export function createWorkspaceApply(
  session: SyncSession,
  onApplied: () => void,
  confirm?: (message: string, details: WriteDetails) => boolean | Promise<boolean>,
  beforeWrite?: () => void,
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
        throw new Error(
          "Spoolman was updated, but its refreshed inventory could not be saved. Reload Spoolman before applying again.",
        );
      }
    },
    confirm,
    recordSyncHistory,
    { ...rollbackHook, historyRecord: withWorkspaceRollback },
    beforeWrite,
  );
}
