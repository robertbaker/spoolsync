import { buildRollback, parseRollback, serializeRollback } from "@spoolsync/core/workflow";

import { local, read, write } from "~/lib/browser/storage/access";
import { SYNC_ROLLBACKS_KEY, type SyncHistoryRecord } from "~/lib/browser/storage/sync-history";
import type { CompletedWrite } from "~/scripts/sync/apply-controller";

const maxEntries = 20;
const maxCharacters = 500_000;

interface SavedRollback {
  id: string;
  identity: string;
  rollback: string;
}

function readSavedRollbacks(): SavedRollback[] {
  try {
    const entries: unknown = JSON.parse(read(local, SYNC_ROLLBACKS_KEY) ?? "[]");
    if (!Array.isArray(entries)) return [];
    return entries
      .filter(
        (entry): entry is SavedRollback =>
          entry &&
          typeof entry.id === "string" &&
          typeof entry.identity === "string" &&
          typeof entry.rollback === "string",
      )
      .slice(0, maxEntries);
  } catch {
    return [];
  }
}

export function savedRollbackIds(): ReadonlySet<string> {
  return new Set(readSavedRollbacks().map(({ id }) => id));
}

export function readHistoryRollback(id: string) {
  const saved = readSavedRollbacks().find((entry) => entry.id === id);
  if (!saved) return null;
  try {
    const document = parseRollback(saved.rollback);
    return document.source === "spoolman"
      ? { id: saved.id, identity: saved.identity, document }
      : null;
  } catch {
    return null;
  }
}

export function withWorkspaceRollback(
  entry: SyncHistoryRecord,
  completed: CompletedWrite,
): SyncHistoryRecord {
  if (entry.source === "spoolman" && completed.changes.length) {
    const document = buildRollback("spoolman", completed.changes, {
      target: "Spoolman",
      now: new Date(),
    });
    if (document.updates.length) {
      const id = crypto.randomUUID();
      const saved = { id, identity: completed.identity, rollback: serializeRollback(document) };
      const entries = [saved, ...readSavedRollbacks()].slice(0, maxEntries);
      let serialized = JSON.stringify(entries);
      while (serialized.length > maxCharacters && entries.length > 1) {
        entries.pop();
        serialized = JSON.stringify(entries);
      }
      if (serialized.length <= maxCharacters && write(local, SYNC_ROLLBACKS_KEY, serialized)) {
        return { ...entry, rollbackId: id };
      }
    }
  }
  return entry;
}
