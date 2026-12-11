import {
  loadMatchDecisions,
  readSnapshot,
  readWatchlist,
  saveSnapshot,
  toggleWatched,
} from "~/lib/browser/storage";
import { local, read, write } from "~/lib/browser/storage/access";
import { loadCleanupSettings } from "~/lib/browser/storage/cleanup";
import { readStockHistory, recordStockPoint } from "~/lib/browser/storage/stock-history";
import { isSampleInventory } from "~/lib/sample-data";
import { readVisits, writeVisits } from "~/lib/since-visit";
import { formatMoney, formatWeight, gramsToUnit, readDisplaySettings } from "~/lib/units";

import type { ChartFormat } from "./insights-charts";
import type { InsightsHistoryStorage } from "./insights-history";
import type { InsightsPanelStorage } from "./insights-panels";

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
