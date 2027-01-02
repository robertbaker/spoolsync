import type { PlannedChange } from "../../core/compare";
import { strictValuesEqual } from "../../core/comparison/record-edits";
import type { ApplyLogEntry } from "../../core/model";
import { validateTargetChanges } from "../../core/plan";
import { applyEachChange, changedFieldNames } from "../../remote-access/apply-loop";
import type { FilamentDbClient } from "./client";
import { mapSpool } from "./map";
import { createRecord, updateRecord } from "./records";

/** Operations required by the write workflow, without HTTP client internals. */
export interface FilamentDbWriteClient extends Pick<FilamentDbClient, "listSpools" | "saveSpool"> {}

/**
 * Writes planned changes to FilamentDB. A POST replaces a whole spool, so each update starts from a
 * freshly fetched copy. Each change is applied and logged on its own.
 */
export async function applyToFilamentDb(
  client: FilamentDbWriteClient,
  changes: PlannedChange[],
  onProgress?: (done: number, total: number) => void,
): Promise<ApplyLogEntry[]> {
  validateTargetChanges("filamentdb", changes);
  if (!changes.length) return [];
  const fresh = new Map<string, Record<string, unknown>>();
  for (const spool of await client.listSpools())
    if (
      spool &&
      typeof spool === "object" &&
      typeof (spool as { serial?: unknown }).serial === "string"
    ) {
      const serial = (spool as { serial: string }).serial;
      if (fresh.has(serial)) throw new Error(`Duplicate FilamentDB spool serial "${serial}".`);
      fresh.set(serial, spool as Record<string, unknown>);
    }

  return applyEachChange(
    changes,
    {
      async write(change, note) {
        if (change.kind === "update") {
          const record = change.requireUnchanged
            ? await currentRollbackRecord(client, change)
            : fresh.get(change.spool.sourceId);
          if (!record)
            throw new Error(
              `Spool ${change.spool.sourceId} no longer exists. Reload the inventory before applying this change.`,
            );
          updateRecord(record, change, note);
          await client.saveSpool(record);
          return `Updated spool ${change.spool.sourceId}: ${changedFieldNames(change).join(", ")}`;
        }
        const record = createRecord(change.values, "FilamentDB", note);
        await client.saveSpool(record);
        return `Created spool ${record["serial"]}`;
      },
      subject: (change) =>
        change.kind === "update" ? `spool ${change.spool.sourceId}` : "new spool",
    },
    onProgress,
  );
}

async function currentRollbackRecord(
  client: FilamentDbWriteClient,
  change: Extract<PlannedChange, { kind: "update" }>,
): Promise<Record<string, unknown> | undefined> {
  const matches = (await client.listSpools()).filter(
    (spool): spool is Record<string, unknown> =>
      !!spool &&
      typeof spool === "object" &&
      (spool as { serial?: unknown }).serial === change.spool.sourceId,
  );
  if (matches.length > 1)
    throw new Error(`Duplicate FilamentDB spool serial "${change.spool.sourceId}".`);
  const record = matches[0];
  if (!record) return;
  const current = mapSpool(record);
  if (change.changes.some(({ field, from }) => !strictValuesEqual(current[field], from)))
    throw new Error(
      "A selected field changed after the rollback was reviewed. Review this spool again.",
    );
  return record;
}
