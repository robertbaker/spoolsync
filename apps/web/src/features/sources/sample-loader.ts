import { SOURCE_IDS } from "@spoolsync/core/core/model";

import { tr } from "../../i18n";
import { hasLoadResult } from "./inventory-storage";
import { announceChange } from "./load-state";
import { sampleInventories, saveSampleInventories } from "./sample-data";

/**
 * Loads sample inventories into browser storage and announces the change; returns a message when
 * saving fails or when inventories are already loaded, so real data is never replaced.
 */
export async function tryLoadSampleInventories(): Promise<string> {
  if (SOURCE_IDS.some(hasLoadResult)) return tr("app.load.msg.samplesOnlyEmpty");
  const results = await sampleInventories();
  // A file or connection may have finished loading while the samples were prepared.
  if (SOURCE_IDS.some(hasLoadResult)) return tr("app.load.msg.samplesOnlyEmpty");
  if (!saveSampleInventories(results)) return tr("app.load.msg.samplesNoSave");
  announceChange();
  return "";
}
