import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
import {
  formatMoney,
  formatWeight,
  gramsToUnit,
  readDisplaySettings,
} from "@spoolsync/web-shared/features/units/units";

import { loadCleanupSettings } from "../cleanup/cleanup-storage";
import { loadMatchDecisions } from "../review/match-decision-storage";
import { isSampleInventory } from "../sources/sample-data";
import type { ChartFormat } from "./charts";
import type { InsightsHistoryStorage } from "./history";
import type { InsightsPanelStorage } from "./panels";
import { readVisits, writeVisits } from "./since-visit";
import { readSnapshot, readWatchlist, saveSnapshot, toggleWatched } from "./snapshot-storage";
import { readStockHistory, recordStockPoint } from "./stock-history-storage";

/** The browser's storage for the insights screen; the pure modules take these as arguments. */
export const browserHistoryStorage: InsightsHistoryStorage = {
  readSnapshot,
  saveSnapshot,
  readVisits,
  writeVisits,
  recordStockPoint,
  isSample: (inventory) => isSampleInventory([inventory]),
};

export const browserPanelStorage: InsightsPanelStorage = {
  readWatchlist,
  readDifferentPairs: () => new Set(loadMatchDecisions().rejected),
};

export { loadCleanupSettings, loadMatchDecisions, readStockHistory, toggleWatched };

/** Chart text in the visitor's chosen weight unit and currency. */
export function browserChartFormat(): ChartFormat {
  const unit = readDisplaySettings().weightUnit;
  return {
    unit,
    weight: (grams) => formatWeight(grams, unit),
    weightValue: (grams) =>
      gramsToUnit(grams, unit).toLocaleString(undefined, {
        maximumFractionDigits: unit === "oz" ? 1 : 0,
      }),
    money: (amount) => formatMoney(amount),
  };
}

/** Remembered chart choices, under the same keys the Load page used (`spoolsync:chart-view`, ...). */
export const readChoice = (key: string): string | null => read(local, key);
export const writeChoice = (key: string, value: string): boolean => write(local, key, value);
