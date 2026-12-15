import { tr } from "../../i18n";
import { announceChange } from "./load-state";
import { sampleInventories, saveSampleInventories } from "./sample-data";

/**
 * Loads sample inventories into browser storage and announces the change; returns an error message
 * if saving fails.
 */
export async function tryLoadSampleInventories(): Promise<string> {
  const results = await sampleInventories();
  if (!saveSampleInventories(results)) return tr("app.load.msg.samplesNoSave");
  announceChange();
  return "";
}
