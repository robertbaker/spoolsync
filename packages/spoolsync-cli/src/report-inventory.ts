import { SOURCE_IDS, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
import { listServices } from "@spoolsync/core/core/services";
import { lowStockRule } from "@spoolsync/core/core/stock";
import {
  formatReorderList,
  hasChanges,
  reorderItems,
  summarizeInventory,
  type InventoryChanges,
} from "@spoolsync/core/workflow";

import type { Options } from "./args";
import { cleanupLines, cleanupSection, runCleanup } from "./cleanup";
import { REPORT_SCHEMA_VERSION, type InventoryReport } from "./json-report";
import { createPalette } from "./presentation";
import { referenceLines, referenceSection, type ReferenceOutcome } from "./reference";
import { buildSpoolsByKey, changeLines } from "./report-shared";
import type { CliOutput } from "./runtime";

/** Reports a run that only summarizes or exports what is loaded, with nothing to compare. */
export function reportInventoryOnly(
  options: Options,
  loaded: ReadonlyMap<SourceId, LoadResult>,
  written: string[],
  output: CliOutput,
  changes?: InventoryChanges,
  reference?: ReferenceOutcome,
): void {
  const rule = lowStockRule((options.lowThreshold ?? 20) as number);
  const summaries = SOURCE_IDS.flatMap((source) => {
    const result = loaded.get(source);
    return result ? [summarizeInventory(result, rule)] : [];
  });
  const spools = summaries.reduce((total, summary) => total + summary.spools, 0);
  const reorder = options.reorder
    ? reorderItems([...loaded.values()], { confirmed: [], rejected: [] }, rule)
    : [];
  const cleanup = options.cleanupReport ? runCleanup(options, loaded) : undefined;
  const csvFile = options.exportCsv;
  const inventoryFiles = written.filter((file) => file !== csvFile);
  if (options.json) {
    const report: InventoryReport = {
      schemaVersion: REPORT_SCHEMA_VERSION,
      report: "inventory",
      ...(options.summary ? { inventories: summaries } : {}),
      ...(options.reorder
        ? {
            reorder: reorder.map(({ spool, fraction }) => ({
              service: spool.source,
              id: spool.sourceId,
              vendor: spool.vendor,
              material: spool.material,
              name: spool.name,
              remainingGrams: spool.remainingWeight,
              fraction,
            })),
          }
        : {}),
      ...(options.summary || options.reorder ? {} : { spools }),
      ...(cleanup ? { cleanup: cleanupSection(cleanup, options) } : {}),
      ...(reference ? { reference: referenceSection(reference, options) } : {}),
      ...(csvFile && written.includes(csvFile) ? { csvExport: csvFile } : {}),
      written: inventoryFiles,
      ...(changes && hasChanges(changes) ? { changesSinceLastRun: changes } : {}),
    };
    output.log(JSON.stringify(report, null, 2));
    return;
  }
  const color = Boolean(output.isTTY);
  const palette = createPalette(color);
  const stderrPalette = createPalette(Boolean(output.stderrIsTTY ?? output.isTTY));
  const spoolsByKey = cleanup || reference ? buildSpoolsByKey(loaded) : undefined;
  for (const [source, result] of loaded)
    for (const warning of result.warnings)
      output.warn(stderrPalette.yellow(`Warning (${source}): ${warning}`));
  if (options.summary) {
    const serviceNames = new Map(listServices(SOURCE_IDS).map(({ id, info }) => [id, info.name]));
    const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
      `${count.toLocaleString("en-US")} ${count === 1 ? singular : pluralForm}`;
    output.log(
      `\n${palette.bold(palette.brand(`Inventory summary — ${plural(spools, "spool")} across ${plural(summaries.length, "inventory", "inventories")}`))}`,
    );
    for (const summary of summaries) {
      output.log(
        `\n${palette.bold(serviceNames.get(summary.source) ?? summary.source)} ${palette.dim(`(${summary.source})`)}\n` +
          `  ${plural(summary.spools, "spool")}` +
          (summary.archived ? ` · ${plural(summary.archived, "archived spool")}` : "") +
          ` · ${plural(summary.brands, "brand")} · ${plural(summary.materials, "material")}` +
          `\n  ${summary.remainingGrams.toLocaleString("en-US")} g remaining` +
          (summary.runningLow
            ? ` · ${palette.yellow(plural(summary.runningLow, "spool running low", "spools running low"))} (threshold: ${options.lowThreshold ?? 20}%)`
            : "") +
          (summary.unknownWeights
            ? ` · ${palette.dim(plural(summary.unknownWeights, "spool without known weight", "spools without known weight"))}`
            : ""),
      );
    }
  }
  if (options.reorder) output.log(formatReorderList(reorder));
  if (cleanup) {
    const text = cleanupLines(cleanup, options, color, spoolsByKey);
    output.log(text.lines.join("\n"));
    for (const warning of text.warnings) output.warn(stderrPalette.yellow(warning));
  }
  if (reference) {
    const text = referenceLines(reference, options, color, spoolsByKey);
    output.log(text.lines.join("\n"));
    for (const warning of text.warnings) output.warn(stderrPalette.yellow(warning));
  }
  if (options.exportCsv && written.includes(options.exportCsv))
    output.log(`Exported ${spools} spool${spools === 1 ? "" : "s"} to ${options.exportCsv}`);
  changeLines(changes, output);
}
