import { afterEach, expect, test } from "bun:test";

import { tr } from "../../i18n";
import { readLoadResult } from "./inventory-storage";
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
