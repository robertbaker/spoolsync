import { canonicalDecisions } from "@spoolsync/core/core/match";
import type { SyncHistory, SyncHistoryEntry, SyncPersistence } from "@spoolsync/core/workflow";
import { syncHistoryLimit } from "@spoolsync/core/workflow";
import { read, session, write } from "@spoolsync/web-shared/browser/storage-access";

import { sanitizeBulkEdits } from "../review/bulk-edit-storage";
import { sanitizeResolutions } from "../review/match-decision-storage";

const key = "spoolsync:sync-history-draft";
const maxCharacters = 1_000_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function decodeEntry(value: unknown): SyncHistoryEntry | undefined {
  if (!isObject(value)) return;
  const { label, resolutions, bulkEdits, decisions, excluded } = value;
  if (
    typeof label !== "string" ||
    !Array.isArray(resolutions) ||
    !Array.isArray(bulkEdits) ||
    !isObject(decisions) ||
    !isStrings(decisions.confirmed) ||
    !isStrings(decisions.rejected) ||
    !isStrings(excluded)
  )
    return;
  const fields = sanitizeResolutions(resolutions);
  const edits = sanitizeBulkEdits(bulkEdits);
  if (fields.size !== resolutions.length || edits.size !== bulkEdits.length) return;
  return {
    label,
    resolutions: fields,
    decisions: canonicalDecisions({ confirmed: decisions.confirmed, rejected: decisions.rejected }),
    excluded: new Set(excluded),
    bulkEdits: edits,
  };
}

function decodeStack(value: unknown): SyncHistoryEntry[] | undefined {
  if (!Array.isArray(value) || value.length > syncHistoryLimit) return;
  const entries = value.map(decodeEntry).filter((entry) => entry !== undefined);
  return entries.length === value.length ? entries : undefined;
}

export function clearSyncHistoryDraft(): void {
  write(session, key, null);
}

export const syncHistoryDraft = {
  scope: (inventories) =>
    JSON.stringify(
      [...inventories]
        .toSorted((a, b) => a.source.localeCompare(b.source))
        .map(({ source, loadedAt, origin, connectionId }) => [
          source,
          loadedAt,
          origin,
          connectionId,
        ]),
    ),
  load(scope) {
    try {
      const value: unknown = JSON.parse(read(session, key) ?? "null");
      if (!isObject(value) || value.version !== 1 || value.scope !== scope) return;
      const undo = decodeStack(value.undo);
      const redo = decodeStack(value.redo);
      return undo && redo ? { undo, redo } : undefined;
    } catch {
      return;
    }
  },
  save(scope, history: SyncHistory) {
    const undo = [...history.undo];
    const redo = [...history.redo];
    while (undo.length || redo.length) {
      const serialized = JSON.stringify({ version: 1, scope, undo, redo }, (_key, value: unknown) =>
        value instanceof Map || value instanceof Set ? [...value] : value,
      );
      if (serialized.length <= maxCharacters && write(session, key, serialized)) {
        return undo.length === history.undo.length && redo.length === history.redo.length
          ? "history"
          : "limited";
      }
      if (undo.length >= redo.length) undo.shift();
      else redo.shift();
    }
    clearSyncHistoryDraft();
    return history.undo.length || history.redo.length ? "unavailable" : "history";
  },
} satisfies NonNullable<SyncPersistence["history"]>;
