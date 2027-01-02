import { gramsToUnit, type WeightUnit } from "../../core/weight-units";
import type { InventoryReport, ReportFormat } from "./inventory-report-types";

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * Inventory files are untrusted, and spreadsheets read cells starting with these characters as
 * formulas, so such cells are prefixed with an apostrophe, as the other CSV exports do.
 */
function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvWeight = (grams: number | null, unit: WeightUnit): string =>
  grams === null ? "" : String(Math.round(gramsToUnit(grams, unit) * 10) / 10);

/**
 * One flat table for spreadsheets: a `section` column says whether a row is the total, a material,
 * a brand or a low spool. Weights are numbers in the chosen unit, named in the column headers.
 */
export function reportCsv(report: InventoryReport, format: ReportFormat): string {
  const unit = format.unit;
  const header = [
    "section",
    "name",
    "brand",
    "spools",
    `left_${unit}`,
    `full_${unit}`,
    "percent_left",
    "spent",
    "location",
  ];
  const rows: Array<Array<string | number>> = [
    [
      "total",
      "All spools",
      "",
      report.spools,
      csvWeight(report.remainingGrams, unit),
      csvWeight(report.fullGrams, unit),
      report.percentLeft ?? "",
      report.spend ?? "",
      "",
    ],
  ];
  for (const [section, list] of [
    ["material", report.byMaterial],
    ["brand", report.byBrand],
  ] as const)
    for (const row of list)
      rows.push([
        section,
        safeText(row.label),
        "",
        row.spools,
        csvWeight(row.remainingGrams, unit),
        csvWeight(row.fullGrams, unit),
        row.fullGrams > 0 ? round1((row.remainingGrams / row.fullGrams) * 100) : "",
        row.spend ?? "",
        "",
      ]);
  for (const row of report.low)
    rows.push([
      "low",
      safeText(row.label),
      safeText(row.brand),
      1,
      csvWeight(row.remainingGrams, unit),
      "",
      row.percent ?? "",
      "",
      safeText(row.location ?? ""),
    ]);
  return `${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
