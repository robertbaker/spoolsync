import { loadSpoolman } from "@spoolsync/core/adapters/spoolman";
import type { PlannedUpdate } from "@spoolsync/core/core/compare";
import {
  executeRollback,
  planRollback,
  type RollbackAttempt,
  type RollbackDocument,
  type RollbackOutcome,
  type RollbackReview,
  type RollbackWrite,
} from "@spoolsync/core/workflow";

import { loadSpoolmanConnection } from "~/lib/browser/storage";
import type { WriteDetails } from "~/scripts/sync/apply-controller";
import type { SyncSession } from "~/scripts/sync/session";

import { createSyncSession } from "./sync-session";
import { createWorkspaceApply } from "./workspace-apply";

export interface HistoryRollback {
  id: string;
  identity: string;
  document: RollbackDocument;
}

export async function loadHistoryRollbackPreview(rollback: HistoryRollback) {
  const connection = loadSpoolmanConnection();
  if (connection?.baseUrl !== rollback.identity) {
    throw new Error(
      "Connect to the original Spoolman server in Add sources to review this rollback.",
    );
  }
  const inventory = await loadSpoolman(connection, { signal: AbortSignal.timeout(15_000) });
  if (
    inventory.connectionId !== rollback.identity ||
    loadSpoolmanConnection()?.baseUrl !== rollback.identity
  ) {
    throw new Error("The Spoolman connection changed. Reopen the rollback preview.");
  }
  const plan = planRollback(rollback.document, inventory, { exact: true });
  return { inventory, plan };
}

interface HistoryRestore {
  session: SyncSession;
  status: HTMLElement;
  confirm(details: WriteDetails, changes: readonly PlannedUpdate[]): Promise<boolean>;
  onApplied(): void;
  isActive(): boolean;
  record(attempt: RollbackAttempt): void;
}

export function executeHistoryRollback(
  rollback: HistoryRollback,
  review: RollbackReview,
  selection: ReadonlySet<string>,
  options: HistoryRestore,
  retry?: readonly RollbackOutcome[],
) {
  return executeRollback(
    rollback.document,
    review,
    selection,
    {
      load: () => loadHistoryRollbackPreview(rollback),
      write: (request) => applyHistoryRollback(request, options),
      now: () => new Date().toISOString(),
      createId: () => crypto.randomUUID(),
      isActive: options.isActive,
      record: options.record,
    },
    retry,
  );
}

async function applyHistoryRollback(
  request: RollbackWrite,
  { session, status, confirm, onApplied }: HistoryRestore,
) {
  const before = request.inventory;
  const restoreSession = createSyncSession(new Map([["spoolman", before]]));
  const controller = createWorkspaceApply(
    restoreSession,
    () => {
      const inventory = restoreSession.loaded.get("spoolman");
      if (inventory) session.loaded.set("spoolman", inventory);
      else session.loaded.delete("spoolman");
      session.recompute();
      onApplied();
    },
    async (_, details) => (await confirm(details, request.changes)) && request.recheck(),
    request.checkpoint,
  );
  await controller.run("spoolman", request.changes, status);
  const after = restoreSession.loaded.get("spoolman");
  return {
    inventory: after !== before ? after : undefined,
    log: controller.logs.get("spoolman"),
  };
}
