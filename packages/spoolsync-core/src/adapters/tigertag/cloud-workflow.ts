import type { PlannedChange } from "../../core/compare";
import type { ApplyLogEntry } from "../../core/model";
import { validateTargetChanges } from "../../core/plan";
import { applyEachChange } from "../../remote-access/apply-loop";
import { systemRuntime, type AdapterRuntime } from "../../remote-access/runtime";
import { structuralEqual } from "./firestore";
import type { TigertagInventoryClient } from "./inventory-client";
import { recordsToSpools } from "./map";
import { racksByNameMap } from "./rack";
import { aspectWarnings, createdRecord, locationWarnings, updatedRecords } from "./records";
import type { TigertagLoadResult, TigertagRaw } from "./schema";

export async function loadTigertagCloud(
  cloud: Pick<TigertagInventoryClient, "uid" | "listInventory" | "listRacks">,
  runtime: AdapterRuntime = systemRuntime,
): Promise<TigertagLoadResult> {
  const [records, racks] = await Promise.all([
    cloud.listInventory(),
    cloud.listRacks ? cloud.listRacks() : Promise.resolve([]),
  ]);
  const { spools, warnings } = recordsToSpools(records, { racks });
  return {
    source: "tigertag",
    origin: "api",
    connectionId: cloud.uid,
    spools,
    warnings,
    loadedAt: new Date(runtime.now()).toISOString(),
    ...(racks.length ? { racks } : {}),
    // As if exported by this account, so a .ttag download restores in place too.
    file: { format: "tigertag", kind: "ttag", version: 1, exportedBy: cloud.uid, records },
  };
}

/** Keys whose value differs between two records, with `undefined` for removed keys. */
function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (key.startsWith("__")) continue;
    if (!structuralEqual(before[key], after[key])) out[key] = after[key];
  }
  return out;
}

/**
 * Writes planned changes to the signed-in TigerTag inventory: only the fields that changed, both
 * documents of a twin, and a fresh `last_update`. New spools become chipless `TigerData_`
 * documents.
 */
export async function applyToTigertagCloud(
  cloud: Pick<TigertagInventoryClient, "writeDocument" | "listRacks">,
  changes: PlannedChange[],
  onProgress?: (done: number, total: number) => void,
  runtime: AdapterRuntime = systemRuntime,
): Promise<ApplyLogEntry[]> {
  validateTargetChanges("tigertag", changes);
  const touchesLocation = changes.some((change) =>
    change.kind === "create"
      ? change.values.location != null
      : change.changes.some((item) => item.field === "location"),
  );
  const racksByName =
    touchesLocation && cloud.listRacks ? racksByNameMap(await cloud.listRacks()) : undefined;
  // Whether the change being written has already saved one chip of a twin, for its failure message.
  let savedChip = false;
  return applyEachChange(
    changes,
    {
      async write(change, note) {
        savedChip = false;
        // The same aspect warnings as the .ttag export, shown on the log line of the change.
        const finish =
          change.kind === "create"
            ? change.values.finish
            : change.changes.find((item) => item.field === "finish")?.to;
        if (typeof finish === "string") for (const text of aspectWarnings(finish)) note(text);
        const location =
          change.kind === "create"
            ? change.values.location
            : change.changes.find((item) => item.field === "location")?.to;
        if (location !== undefined)
          for (const text of locationWarnings(location, racksByName)) note(text);
        if (change.kind === "update") {
          const { records: originals } = change.spool.raw as TigertagRaw;
          const updated = updatedRecords(change, racksByName);
          // A twin loads from its first chip, so that one goes last: if a write fails, the next load
          // still shows the difference and a second sync finishes the job.
          for (const [index, record] of updated.entries().toArray().reverse()) {
            const original = originals[index]!;
            const fields = changedFields(original, record);
            if (!Object.keys(fields).length) continue;
            const version = original["__updateTime"];
            const patch = { ...fields, last_update: runtime.now() };
            const id = String(original["__docId"] ?? original.uid);
            if (typeof version === "string")
              await cloud.writeDocument(id, patch, { expectedUpdateTime: version });
            else if (typeof original["__docId"] === "string")
              await cloud.writeDocument(id, patch, {
                expectedFields: Object.fromEntries(
                  Object.keys(fields).map((key) => [key, original[key]]),
                ),
              });
            else await cloud.writeDocument(id, patch);
            savedChip = true;
          }
          const twin = updated.length > 1 ? " (both chips)" : "";
          return `Updated ${change.spool.name ?? change.spool.sourceId}${twin}`;
        }
        // One instant for the whole document, so its timestamps agree.
        const now = runtime.now();
        const record = createdRecord(
          change,
          { now: () => now, randomUUID: runtime.randomUUID },
          racksByName,
        );
        await cloud.writeDocument(record.uid, { ...record, last_update: now }, { create: true });
        return `Created ${record.uid}`;
      },
      subject: (change) => (change.kind === "update" ? change.spool.sourceId : "a new spool"),
      partialWrite: () => (savedChip ? " One chip was saved; sync again to finish the other." : ""),
    },
    onProgress,
  );
}
