import { expect, test } from "bun:test";

import { groupKey, pairKey } from "@spoolsync/core/core/match";
import type { LoadResult } from "@spoolsync/core/core/model";
import { makeSpool } from "@spoolsync/core/core/testing";
import { findMatches } from "@spoolsync/core/planner";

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
import { readLoadResult, saveLoadResult } from "./inventory-storage";
import {
  clearSampleData,
  isSampleInventory,
  sampleInventories,
  saveSampleInventories,
} from "./sample-data";

function realInventory(): LoadResult {
  return {
    source: "spoolio",
    origin: "file",
    spools: [makeSpool("spoolio", "sample-production-1")],
    warnings: [],
    loadedAt: "2026-12-16T12:00:00.000Z",
  };
}

test("sample inventories load cleanly and exercise matching", async () => {
  const results = await sampleInventories();
  expect(isSampleInventory(results)).toBe(true);
  const altered = {
    ...results[0]!,
    spools: results[0]!.spools.map((spool) => ({
      ...spool,
      raw: { ...(spool.raw as object), brand: "Another inventory" },
    })),
  };
  expect(isSampleInventory([altered])).toBe(false);
  expect(results.map((result) => result.source)).toEqual(["spoolio", "filameter"]);
  expect(results.every((result) => result.warnings.length === 0)).toBe(true);
  expect(results.map((result) => result.spools.length)).toEqual([4, 4]);
  const ids = results.flatMap((result) => result.spools.map((spool) => spool.sourceId));
  expect(ids.every((id) => id.startsWith("sample-"))).toBe(true);

  const match = findMatches(
    results.flatMap((result) => result.spools),
    { confirmed: [], rejected: [] },
  );
  // Three look-alike pairs are suggested, and nothing is linked without an answer.
  expect(match.suggestions.length).toBe(3);
  expect(match.groups.filter((group) => group.status === "linked")).toHaveLength(0);
});

test("a partial sample save is rolled back when session storage fails", async () => {
  localStorage.clear();
  sessionStorage.clear();
  const storage = sessionStorage;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")!;
  let failed = false;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: storage.getItem.bind(storage),
      removeItem: storage.removeItem.bind(storage),
      setItem(key: string, value: string) {
        if (key === "spoolsync:load:filameter") {
          failed = true;
          throw new DOMException("Storage is full", "QuotaExceededError");
        }
        storage.setItem(key, value);
      },
    },
  });
  try {
    const results = await sampleInventories();
    expect(saveSampleInventories(results)).toBe(false);
    expect(failed).toBe(true);
    expect(readLoadResult("spoolio")).toBeNull();
    expect(readLoadResult("filameter")).toBeNull();
  } finally {
    Object.defineProperty(globalThis, "sessionStorage", descriptor);
    localStorage.clear();
    sessionStorage.clear();
  }
});

test("saving samples refuses to replace a real inventory, even if its ID starts with sample-", async () => {
  sessionStorage.clear();
  try {
    const samples = await sampleInventories();
    const real = realInventory();
    expect(saveLoadResult(real)).toBe(true);
    expect(isSampleInventory([real])).toBe(false);
    expect(saveSampleInventories(samples)).toBe(false);
    expect(readLoadResult("spoolio")).toEqual(real);
    expect(readLoadResult("filameter")).toBeNull();
  } finally {
    sessionStorage.clear();
  }
});

test("clearing demo data keeps real inventories and workspace choices", async () => {
  localStorage.clear();
  sessionStorage.clear();
  try {
    const demo = "filameter:sample-filameter-1";
    const real = "spoolio:sample-production-1";
    const realPair = pairKey(real, "filameter:real-2");
    const demoPair = pairKey(demo, real);
    const demoGroup = groupKey([demo, real]);
    const realGroup = groupKey([real, "filameter:real-2"]);
    expect(saveSampleInventories(await sampleInventories())).toBe(true);
    expect(saveLoadResult(realInventory())).toBe(true);
    saveMatchDecisions({ confirmed: [demoPair, realPair], rejected: [] });
    const resolution = { values: { remainingWeight: 250 }, createIn: [] };
    saveResolutions(
      new Map([
        [demoGroup, resolution],
        [realGroup, resolution],
      ]),
    );
    saveBulkEdits(
      new Map([
        [demoGroup, { location: "Shelf A" }],
        [realGroup, { location: "Shelf B" }],
      ]),
    );
    saveAcceptedCleanups([
      { spoolKey: demo, field: "vendor", before: "prusament", after: "Prusament" },
      { spoolKey: real, field: "vendor", before: "bambu", after: "Bambu" },
    ]);
    saveAcceptedReferences([
      {
        spoolKey: demo,
        field: "colors",
        before: [],
        after: ["000000"],
        providerId: "3dfp",
        referenceId: "ref-1",
      },
      {
        spoolKey: real,
        field: "colors",
        before: [],
        after: ["FFFFFF"],
        providerId: "3dfp",
        referenceId: "ref-2",
      },
    ]);
    saveReferenceChoices(
      new Map([
        [demo, "ref-1"],
        [real, "ref-2"],
      ]),
    );
    saveReferenceRuledOut([demo, real]);

    clearSampleData(["spoolio", "filameter"]);

    expect(readLoadResult("spoolio")).toEqual(realInventory());
    expect(readLoadResult("filameter")).toBeNull();
    expect(loadMatchDecisions()).toEqual({ confirmed: [realPair], rejected: [] });
    expect([...loadResolutions().keys()]).toEqual([realGroup]);
    expect([...loadBulkEdits().keys()]).toEqual([realGroup]);
    expect(loadAcceptedCleanups().map((item) => item.spoolKey)).toEqual([real]);
    expect(loadAcceptedReferences().map((item) => item.spoolKey)).toEqual([real]);
    expect([...loadReferenceChoices().keys()]).toEqual([real]);
    expect(loadReferenceRuledOut()).toEqual([real]);
  } finally {
    localStorage.clear();
    sessionStorage.clear();
  }
});
