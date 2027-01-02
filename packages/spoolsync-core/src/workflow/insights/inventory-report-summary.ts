import type { InventoryReport, ReportFormat } from "./inventory-report-types";

export const reportDate = (report: InventoryReport): string => report.generatedAt.slice(0, 10);

/** `spoolsync-inventory-report-2026-11-03.md` */
export function reportFilename(report: InventoryReport, extension: "md" | "csv" | "html"): string {
  return `spoolsync-inventory-report-${reportDate(report)}.${extension}`;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Summary lines shared by the Markdown and on-screen versions. */
export function summaryLines(
  report: InventoryReport,
  format: ReportFormat,
): Array<[string, string]> {
  const lines: Array<[string, string]> = [
    ["Spools", report.spools.toLocaleString()],
    ["Filament left", format.weight(report.remainingGrams)],
    ["Full weight", report.fullGrams ? format.weight(report.fullGrams) : "–"],
    ["Percent left", report.percentLeft === null ? "–" : `${report.percentLeft}%`],
    ["Running low", report.low.length.toLocaleString()],
  ];
  if (report.spend !== null)
    lines.push([
      "Spent",
      `${format.money(report.spend)} on ${plural(report.pricedSpools, "priced spool")}`,
    ]);
  if (report.valueRemaining !== null)
    lines.push(["Value still on spools", format.money(report.valueRemaining)]);
  return lines;
}

/** Notes that qualify the numbers, so a report is never read as more exact than it is. */
export function reportNotes(report: InventoryReport): string[] {
  const notes: string[] = [];
  if (report.unknownWeights)
    notes.push(
      `${plural(report.unknownWeights, "spool")} without a recorded remaining weight count as 0 in the totals.`,
    );
  if (report.archived)
    notes.push(
      report.includesArchived
        ? `${plural(report.archived, "archived spool")} included.`
        : `${plural(report.archived, "archived spool")} left out.`,
    );
  if (report.spend !== null) notes.push("Prices are as recorded, with no currency conversion.");
  notes.push(
    `Linked spools are counted once across ${report.services.join(", ") || "no services"}.`,
  );
  return notes;
}
