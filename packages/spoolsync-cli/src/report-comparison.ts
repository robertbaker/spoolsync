import { compareGroup, formatValue } from "@spoolsync/core/core/compare";
import {
  SOURCE_IDS,
  isWritableSource,
  type ApplyLogEntry,
  type CommonSpool,
  type LoadResult,
  type SourceId,
} from "@spoolsync/core/core/model";
import { listServices } from "@spoolsync/core/core/services";
import { hasChanges, type InventoryChanges } from "@spoolsync/core/workflow";

import type { Options } from "./args";
import { cleanupLines, cleanupSection } from "./cleanup";
import { formatPairArg } from "./decisions";
import { publicApplyLog, REPORT_SCHEMA_VERSION, type CompareReport } from "./json-report";
import type { createCliPlan } from "./planning";
import { applyResults, createPalette, spoolSummary, textTable } from "./presentation";
import { referenceLines, referenceSection, type ReferenceOutcome } from "./reference";
import { buildSpoolsByKey, changeLines, pendingMatches } from "./report-shared";
import type { CliOutput } from "./runtime";

export interface WorkflowReport {
  loaded: ReadonlyMap<SourceId, LoadResult>;
  planning: ReturnType<typeof createCliPlan>;
  applied: ApplyLogEntry[] | undefined;
  written: string[];
  exportWarnings: Array<{ source: SourceId; message: string }>;
  /** Rollback files saved before writing to a service. */
  rollbackFiles?: string[];
  referenceReport?: ReferenceOutcome;
  /** With `--watch`, what differs from the previous run. */
  changes?: InventoryChanges;
}

export function reportWorkflow(
  options: Options,
  {
    loaded,
    planning,
    applied,
    written,
    exportWarnings,
    rollbackFiles = [],
    referenceReport,
    changes,
  }: WorkflowReport,
  output: CliOutput,
): void {
  const { spools, matches, summary } = planning;
  const reference = planning.reference ?? referenceReport;
  const csvFile = options.exportCsv;
  const inventoryFiles = written.filter((file) => file !== csvFile);
  if (options.json) {
    const report: CompareReport = {
      schemaVersion: REPORT_SCHEMA_VERSION,
      report: "compare",
      ...summary,
      pendingMatches: pendingMatches(matches.suggestions),
      ...(planning.cleanup ? { cleanup: cleanupSection(planning.cleanup, options) } : {}),
      ...(reference ? { reference: referenceSection(reference, options) } : {}),
      applied: publicApplyLog(applied),
      written: inventoryFiles,
      ...(csvFile && written.includes(csvFile) ? { csvExport: csvFile } : {}),
      exportWarnings,
      ...(rollbackFiles.length ? { rollbackFiles } : {}),
      ...(changes && hasChanges(changes) ? { changesSinceLastRun: changes } : {}),
    } as CompareReport;
    output.log(JSON.stringify(report, null, 2));
  } else {
    const color = Boolean(output.isTTY);
    const palette = createPalette(color);
    const stderrPalette = createPalette(Boolean(output.stderrIsTTY ?? output.isTTY));
    const serviceNames = new Map(listServices(SOURCE_IDS).map(({ id, info }) => [id, info.name]));
    const heading = (title: string) => `\n${palette.bold(palette.brand(title))}`;
    const changeRows = SOURCE_IDS.filter((source) => loaded.has(source)).map((source) => {
      const result = loaded.get(source)!;
      const target = !isWritableSource(source)
        ? "Read only"
        : result.origin === "api"
          ? options.apply
            ? "Remote API"
            : "Preview; add --apply"
          : options.outputDir
            ? "File export"
            : "Preview; add --output-dir";
      return [
        `${serviceNames.get(source) ?? source} (${source})`,
        String(result.spools.length),
        String(summary.changes[source]?.updates ?? 0),
        String(summary.changes[source]?.creates ?? 0),
        target,
      ];
    });
    const totals = changeRows.reduce(
      (total, row) => {
        total.spools += Number(row[1]);
        total.updates += Number(row[2]);
        total.creates += Number(row[3]);
        return total;
      },
      { spools: 0, updates: 0, creates: 0 },
    );
    output.log(heading("Comparison"));
    output.log(
      `${spools.length} spool${spools.length === 1 ? "" : "s"} in ${loaded.size} inventories; ${matches.groups.length} group${matches.groups.length === 1 ? "" : "s"}, ${matches.suggestions.length} match suggestion${matches.suggestions.length === 1 ? "" : "s"}.`,
    );
    output.log(heading("Planned changes"));
    output.log(
      textTable(
        ["Inventory", "Spools", "Updates", "Creates", "Write target"],
        [
          ...changeRows,
          ["Total", String(totals.spools), String(totals.updates), String(totals.creates), ""],
        ],
        [1, 2, 3],
        color,
        (cell, _rowIndex, colIndex, rawCell) => {
          if (colIndex === 2 && Number(rawCell) > 0) return palette.brand(cell);
          if (colIndex === 3 && Number(rawCell) > 0) return palette.green(cell);
          if (colIndex === 4 && (rawCell === "Read only" || rawCell.startsWith("Preview;")))
            return palette.dim(cell);
          return cell;
        },
      ),
    );
    if (!Object.values(summary.changes).some((counts) => counts.updates || counts.creates))
      output.log(palette.dim("  No updates or creations planned."));
    const spoolsByKey =
      summary.unresolved.length || matches.suggestions.length || planning.cleanup || reference
        ? buildSpoolsByKey(loaded)
        : new Map<string, CommonSpool>();
    if (summary.unresolved.length) {
      output.log(heading("Unresolved fields"));
      output.log(
        `${summary.unresolved.length} field conflict${summary.unresolved.length === 1 ? " remains" : "s remain"} unresolved; those values will be left as-is.`,
      );
      const unresolved = new Set(
        summary.unresolved.map(({ group, field }) => JSON.stringify([group, field])),
      );
      for (const group of matches.groups) {
        const groupLabel = spoolSummary(
          SOURCE_IDS.map((source) => group.members[source]).find(Boolean),
        );
        for (const comparison of compareGroup(group)) {
          if (!unresolved.has(JSON.stringify([group.id, comparison.field]))) continue;
          output.log(
            `  ${palette.bold(group.id)}: ${palette.yellow(comparison.field)}${groupLabel ? ` ${palette.dim(`(${groupLabel})`)}` : ""}`,
          );
          for (const option of comparison.options)
            output.log(
              `    ${option.sources.join(", ")}: ${JSON.stringify(formatValue(comparison.field, option.value))}`,
            );
        }
      }
      output.log(
        palette.dim(
          "Use --resolve <field=source> to choose a loaded source for a field across all groups (or run with --interactive).",
        ),
      );
    }
    if (planning.cleanup) {
      const text = cleanupLines(planning.cleanup, options, color, spoolsByKey);
      output.log(text.lines.join("\n"));
      for (const warning of text.warnings) output.warn(stderrPalette.yellow(warning));
    }
    if (reference) {
      const text = referenceLines(reference, options, color, spoolsByKey);
      output.log(text.lines.join("\n"));
      for (const warning of text.warnings) output.warn(stderrPalette.yellow(warning));
    }
    if (matches.suggestions.length) {
      output.log(heading("Possible matches (not linked automatically)"));
      for (const suggestion of matches.suggestions) {
        const left = spoolSummary(spoolsByKey.get(suggestion.pair[0])) || suggestion.pair[0];
        const right = spoolSummary(spoolsByKey.get(suggestion.pair[1])) || suggestion.pair[1];
        const details = [
          left !== suggestion.pair[0] || right !== suggestion.pair[1]
            ? `${left} ↔ ${right}`
            : undefined,
          `score ${suggestion.score}`,
          ...suggestion.reasons,
        ]
          .filter(Boolean)
          .join("; ");
        output.log(
          `Match suggestion: ${palette.brand(formatPairArg(suggestion.pair))} ${palette.dim(`(${details})`)}`,
        );
      }
      output.log(
        palette.dim(
          "Use --confirm <pair> to link a suggested pair or --reject <pair> to keep it separate (or run with --interactive).",
        ),
      );
    }
    for (const [source, result] of loaded)
      for (const warning of result.warnings)
        output.warn(stderrPalette.yellow(`Warning (${source}): ${warning}`));
    for (const problem of matches.problems)
      output.warn(stderrPalette.yellow(`Warning: ${problem}`));
    for (const warning of exportWarnings)
      output.warn(stderrPalette.yellow(`Export warning (${warning.source}): ${warning.message}`));
    output.log(heading("Results"));
    if (inventoryFiles.length)
      output.log(
        `Wrote ${inventoryFiles.length} updated inventory file${inventoryFiles.length === 1 ? "" : "s"}:\n${inventoryFiles.map((file) => `  ${file}`).join("\n")}`,
      );
    if (csvFile && written.includes(csvFile))
      output.log(`Exported ${spools.length} spool${spools.length === 1 ? "" : "s"} to ${csvFile}`);
    if (options.apply) output.log(applyResults(applied ?? [], color));
    else
      output.log(
        palette.dim(
          written.length
            ? "No remote services were modified."
            : "Dry run only. No files or remote services were modified.",
        ),
      );
    const fileTargets = SOURCE_IDS.filter(
      (source) =>
        isWritableSource(source) && (options.inputs.has(source) || options.empty.includes(source)),
    );
    const apiTargets = SOURCE_IDS.filter(
      (source) => isWritableSource(source) && loaded.get(source)?.origin === "api",
    );
    if ((!options.outputDir && fileTargets.length) || (!options.apply && apiTargets.length)) {
      output.log(heading("Next steps"));
      if (!options.outputDir && fileTargets.length)
        output.log(
          `  Add ${palette.brand("--output-dir <dir>")} to write inventory files for: ${fileTargets.join(", ")}.`,
        );
      if (!options.apply && apiTargets.length)
        output.log(
          `  Add ${palette.brand("--apply")} to write planned changes to: ${apiTargets.join(", ")}.`,
        );
    }
    if (rollbackFiles.length)
      output.log(
        `Rollback ${rollbackFiles.length === 1 ? "file" : "files"} (keep ${rollbackFiles.length === 1 ? "it" : "them"} to take this back with --restore-rollback):\n${rollbackFiles.map((file) => `  ${file}`).join("\n")}`,
      );
    changeLines(changes, output);
  }
}
