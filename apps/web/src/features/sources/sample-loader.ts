import { SOURCE_IDS } from "@spoolsync/core/core/model";

import { tr } from "../../i18n";
import { readLoadResult } from "./inventory-storage";
import { announceChange } from "./load-state";
import { sampleInventories, saveSampleInventories } from "./sample-data";

/**
 * Loads sample inventories into browser storage and announces the change; returns a message when
 * saving fails or when inventories are already loaded, so real data is never replaced.
 */
export async function tryLoadSampleInventories(): Promise<string> {
  if (SOURCE_IDS.some((source) => readLoadResult(source)))
    return tr("app.load.msg.samplesOnlyEmpty");
  const results = await sampleInventories();
  if (!saveSampleInventories(results)) return tr("app.load.msg.samplesNoSave");
  announceChange();
  return "";
}
