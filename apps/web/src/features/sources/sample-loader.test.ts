import { afterEach, expect, test } from "bun:test";

import { makeSpool } from "@spoolsync/core/core/testing";

import { tr } from "../../i18n";
import { readLoadResult, saveLoadResult } from "./inventory-storage";
import { clearSampleData } from "./sample-data";
import { tryLoadSampleInventories } from "./sample-loader";

afterEach(() => clearSampleData(["spoolio", "filameter"]));

test("sample data loads into empty storage but never over loaded inventories", async () => {
  localStorage.clear();
  sessionStorage.clear();
  expect(await tryLoadSampleInventories()).toBe("");
  const loaded = readLoadResult("spoolio");
  expect(loaded).not.toBeNull();

  // Something is loaded now, so a second request is refused with the Load page's message.
  expect(await tryLoadSampleInventories()).toBe(tr("app.load.msg.samplesOnlyEmpty"));
  expect(readLoadResult("spoolio")).toEqual(loaded);
});

test("a real inventory loaded while samples are preparing is kept", async () => {
  sessionStorage.clear();
  const pending = tryLoadSampleInventories();
  const inventory = {
    source: "spoolio" as const,
    loadedAt: "2026-12-16T12:00:00.000Z",
    spools: [makeSpool("spoolio", "real-spool")],
    warnings: [],
  };
  expect(saveLoadResult(inventory)).toBe(true);

  expect(await pending).toBe(tr("app.load.msg.samplesOnlyEmpty"));
  expect(readLoadResult("spoolio")).toEqual(inventory);
  expect(readLoadResult("filameter")).toBeNull();
});
