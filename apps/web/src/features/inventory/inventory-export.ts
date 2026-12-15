import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
import { combinedInventoryCsv } from "@spoolsync/core/workflow";
import { asLoadResult, viewFilename, viewJson } from "@spoolsync/core/workflow";

/**
 * Files the Inventory screen offers: the current view as CSV or JSON, and every loaded spool as one
 * CSV. CSV files start with a byte-order mark so Excel reads them as UTF-8, as the Astro page does.
 * Weights are always grams, whatever display unit is chosen.
 */

export interface TextFile {
  filename: string;
  text: string;
  type: string;
}

const BOM = "\uFEFF";

export function viewCsvFile(spools: readonly CommonSpool[], now: Date): TextFile {
  const { csv } = combinedInventoryCsv([asLoadResult(spools, now.toISOString())]);
  return {
    filename: viewFilename("csv", now),
    text: `${BOM}${csv}`,
    type: "text/csv",
  };
}

export function viewJsonFile(spools: readonly CommonSpool[], now: Date): TextFile {
  return {
    filename: viewFilename("json", now),
    text: viewJson(spools, now.toISOString()),
    type: "application/json",
  };
}

/** `spoolsync-inventory-2026-12-11.csv` with every spool of every loaded service. */
export function combinedCsvFile(inventories: readonly LoadResult[], now: Date): TextFile {
  const { csv } = combinedInventoryCsv(inventories);
  return {
    filename: `spoolsync-inventory-${now.toISOString().slice(0, 10)}.csv`,
    text: `${BOM}${csv}`,
    type: "text/csv",
  };
}

/** Saves a text file through a temporary object URL. */
export function downloadTextFile(file: TextFile): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: `${file.type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
