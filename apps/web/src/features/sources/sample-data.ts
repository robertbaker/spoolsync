import { groupKey, splitPairKey } from "@spoolsync/core/core/match";
import { SOURCE_IDS, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
import { loadInventoryFile, spoolKey } from "@spoolsync/core/workflow";

import { loadAcceptedCleanups, saveAcceptedCleanups } from "../cleanup/cleanup-storage";
import {
  loadAcceptedReferences,
  loadReferenceChoices,
  loadReferenceRuledOut,
  saveAcceptedReferences,
  saveReferenceChoices,
  saveReferenceRuledOut,
} from "../reference/reference-storage";
import { loadBulkEdits, saveBulkEdits } from "../review/bulk-edit-storage";
import {
  loadMatchDecisions,
  loadResolutions,
  saveMatchDecisions,
  saveResolutions,
} from "../review/match-decision-storage";
import {
  clearLoadResult,
  hasLoadResult,
  readLoadResult,
  saveLoadResult,
} from "./inventory-storage";

/**
 * A small invented inventory in two writable services, so a first-time visitor can see matching,
 * conflicts, and apply without exporting anything. Two spools differ in remaining weight, two pairs
 * look alike without sharing an ID (so they are suggested), and each service has one spool the
 * other lacks.
 */
const spoolio = {
  version: 1,
  filaments: [
    {
      id: "sample-spoolio-1",
      type: "PLA",
      brand: "Prusament",
      colorName: "Galaxy Black",
      colorHex: "#1A1A1A",
      diameter: 1.75,
      weightTotal: 1000,
      weightRemaining: 640,
    },
    {
      id: "sample-spoolio-2",
      type: "PETG",
      brand: "Prusament",
      colorName: "Orange",
      colorHex: "#F26B21",
      diameter: 1.75,
      weightTotal: 1000,
      weightRemaining: 820,
    },
    {
      id: "sample-spoolio-3",
      type: "PLA",
      brand: "Polymaker",
      colorName: "Teal",
      colorHex: "#1F9E9A",
      diameter: 1.75,
      weightTotal: 1000,
      weightRemaining: 300,
    },
    {
      id: "sample-spoolio-4",
      type: "PLA",
      brand: "eSun",
      colorName: "Silk Gold",
      colorHex: "#D4AF37",
      diameter: 1.75,
      weightTotal: 1000,
      weightRemaining: 900,
    },
  ],
};

const filameter = {
  regular: [
    {
      _id: "sample-filameter-1",
      filament: "Galaxy Black",
      material: "PLA",
      brand: "Prusament",
      color: "#1A1A1A",
      total_weight: 1000,
      used_weight: 400,
    },
    {
      _id: "sample-filameter-2",
      filament: "Orange",
      material: "PETG",
      brand: "Prusament",
      color: "#F26B21",
      total_weight: 1000,
      used_weight: 180,
    },
    {
      _id: "sample-filameter-3",
      filament: "Silk Gold",
      material: "PLA",
      brand: "eSun",
      color: "#D4AF37",
      total_weight: 1000,
      used_weight: 100,
    },
    {
      _id: "sample-filameter-4",
      filament: "Signal Red",
      material: "PLA",
      brand: "Elegoo",
      color: "#D62828",
      total_weight: 1000,
      used_weight: 0,
    },
  ],
};

export async function sampleInventories(): Promise<LoadResult[]> {
  return [
    await loadInventoryFile("spoolio", JSON.stringify(spoolio)),
    await loadInventoryFile("filameter", JSON.stringify(filameter)),
  ];
}

/** Saves every sample inventory, clearing any earlier samples if a later save fails. */
export function saveSampleInventories(results: readonly LoadResult[]): boolean {
  if (SOURCE_IDS.some(hasLoadResult)) return false;
  const saved: LoadResult["source"][] = [];
  for (const result of results) {
    if (!saveLoadResult(result)) {
      for (const source of saved) clearLoadResult(source);
      return false;
    }
    saved.push(result.source);
  }
  return true;
}

const SAMPLE_RECORDS: Partial<Record<SourceId, ReadonlyMap<string, object>>> = {
  spoolio: new Map(spoolio.filaments.map((row) => [row.id, row])),
  filameter: new Map(filameter.regular.map((row) => [row._id, row])),
};

function isSampleResult(result: LoadResult): boolean {
  const expected = SAMPLE_RECORDS[result.source];
  if (!expected || result.origin === "api" || result.spools.length !== expected.size) return false;
  const ids = new Set(result.spools.map(({ sourceId }) => sourceId));
  return (
    ids.size === expected.size &&
    result.spools.every(({ sourceId, raw }) => {
      const row = expected.get(sourceId);
      if (!row || !raw || typeof raw !== "object" || Array.isArray(raw)) return false;
      const fields = Object.entries(row);
      return (
        Object.keys(raw).length === fields.length &&
        fields.every(
          ([key, value]) =>
            Object.hasOwn(raw, key) && (raw as Record<string, unknown>)[key] === value,
        )
      );
    })
  );
}

/** Whether every loaded spool came from the sample data, so the page can say so. */
export function isSampleInventory(results: Iterable<LoadResult>): boolean {
  const inventories = [...results];
  return inventories.length > 0 && inventories.every(isSampleResult);
}

/** Removes the sample inventories and any match answers given about them; real data is untouched. */
export function clearSampleData(sources: readonly SourceId[]): void {
  const sampleKeys = new Set<string>();
  for (const source of sources) {
    const current = readLoadResult(source);
    if (!current || !isSampleResult(current)) continue;
    for (const spool of current.spools) sampleKeys.add(spoolKey(spool));
    clearLoadResult(source);
  }
  if (!sampleKeys.size) return;

  const groupParts = new Set([...sampleKeys].map((key) => groupKey([key])));
  const sampleGroup = (key: string) => key.split("+").some((part) => groupParts.has(part));
  const samplePair = (key: string) => splitPairKey(key)?.some((part) => sampleKeys.has(part));
  saveResolutions(new Map([...loadResolutions()].filter(([key]) => !sampleGroup(key))));
  const decisions = loadMatchDecisions();
  saveMatchDecisions({
    confirmed: decisions.confirmed.filter((pair) => !samplePair(pair)),
    rejected: decisions.rejected.filter((pair) => !samplePair(pair)),
  });
  const bulkEdits = loadBulkEdits();
  for (const key of bulkEdits.keys()) {
    if (sampleGroup(key)) bulkEdits.delete(key);
  }
  saveBulkEdits(bulkEdits);
  saveAcceptedCleanups(loadAcceptedCleanups().filter((entry) => !sampleKeys.has(entry.spoolKey)));
  saveAcceptedReferences(
    loadAcceptedReferences().filter((entry) => !sampleKeys.has(entry.spoolKey)),
  );
  const refChoices = loadReferenceChoices();
  for (const key of refChoices.keys()) {
    if (sampleKeys.has(key)) refChoices.delete(key);
  }
  saveReferenceChoices(refChoices);
  saveReferenceRuledOut(loadReferenceRuledOut().filter((key) => !sampleKeys.has(key)));
}
