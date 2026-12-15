import type { WritableSourceId } from "@spoolsync/core/core/model";
import { buildRollback, serializeRollback, type RollbackDocument } from "@spoolsync/core/workflow";

import { download } from "../../browser/file-download";
import { readPreferences } from "../settings/preferences";

/** Whether a rollback file is saved before each write. On unless the person turned it off. */
export const rollbackEnabled = () => readPreferences().rollbackBeforeApply !== false;

/** Saves the rollback file through the browser's download, named for the service and the time. */
export function saveRollbackFile(document: RollbackDocument): void {
  const stamp = document.createdAt.replace(/[:.]/g, "-").replace(/Z$/, "");
  download(
    `spoolsync-rollback-${document.source}-${stamp}.json`,
    serializeRollback(document),
    "application/json",
  );
}

/** The ApplyController's hook: build and save the file just before a write. */
export const rollbackHook = {
  enabled: rollbackEnabled,
  build: (source: WritableSourceId, changes: Parameters<typeof buildRollback>[1], target: string) =>
    buildRollback(source, changes, { target, now: new Date() }),
  save: saveRollbackFile,
};
