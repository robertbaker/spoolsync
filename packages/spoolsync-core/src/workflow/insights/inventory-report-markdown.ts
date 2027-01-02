import { reportNotes, summaryLines } from "./inventory-report-summary";
import type { InventoryReport, ReportFormat, ReportRow } from "./inventory-report-types";

const mdCell = (text: string): string =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ");

function mdTable(headers: string[], rows: string[][]): string[] {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(mdCell).join(" | ")} |`),
  ];
}

const groupRows = (rows: readonly ReportRow[], format: ReportFormat): string[][] =>
  rows.map((row) => [
    row.label,
    String(row.spools),
    format.weight(row.remainingGrams),
    row.spend === null ? "–" : format.money(row.spend),
  ]);

/** The report as Markdown: headings, a summary list, and pipe tables. */
export function reportMarkdown(report: InventoryReport, format: ReportFormat): string {
  const lines = [
    "# SpoolSync inventory report",
    "",
    `Generated ${report.generatedAt.slice(0, 10)} from ${report.services.join(", ") || "no services"}.`,
    "",
    "## Summary",
    "",
    ...summaryLines(report, format).map(([name, value]) => `- **${name}:** ${mdCell(value)}`),
    "",
    "## By material",
    "",
    ...mdTable(["Material", "Spools", "Left", "Spent"], groupRows(report.byMaterial, format)),
    "",
    "## By brand",
    "",
    ...mdTable(["Brand", "Spools", "Left", "Spent"], groupRows(report.byBrand, format)),
    "",
    "## Running low",
    "",
    ...(report.low.length
      ? mdTable(
          ["Spool", "Brand", "Left", "Percent", "Location"],
          report.low.map((row) => [
            row.label,
            row.brand,
            format.weight(row.remainingGrams),
            row.percent === null ? "–" : `${row.percent}%`,
            row.location ?? "",
          ]),
        )
      : ["Nothing is running low."]),
    "",
    ...reportNotes(report).map((note) => `> ${note}`),
    "",
  ];
  return lines.join("\n");
}
