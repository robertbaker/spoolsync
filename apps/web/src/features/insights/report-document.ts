import {
  reportNotes,
  summaryLines,
  type InventoryReport,
  type ReportFormat,
  type ReportRow,
} from "@spoolsync/core/workflow";
import { h } from "@spoolsync/web-shared/browser/dom-elements";

/** Standalone styles for the downloaded HTML file, which has none of the site's CSS. */
const DOWNLOAD_STYLE = `body{font:14px/1.5 system-ui,sans-serif;max-width:48rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a}
h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:1.5rem}table{border-collapse:collapse;width:100%}
th,td{border-bottom:1px solid #ddd;padding:.3rem .5rem;text-align:left}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.2rem 1rem}dt{color:#555}dd{margin:0;font-weight:600}.notes{color:#555;font-size:.85rem}`;

function groupTable(
  caption: string,
  firstColumn: string,
  rows: readonly ReportRow[],
  format: ReportFormat,
) {
  const header = (text: string, numeric = false) =>
    h("th", { scope: "col", class: numeric ? "num" : "" }, text);
  return h(
    "table",
    {},
    h("caption", { class: "sr-only" }, caption),
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        header(firstColumn),
        header("Spools", true),
        header("Left", true),
        header("Spent", true),
      ),
    ),
    h(
      "tbody",
      {},
      ...rows.map((row) =>
        h(
          "tr",
          {},
          h("th", { scope: "row" }, row.label),
          h("td", { class: "num" }, String(row.spools)),
          h("td", { class: "num" }, format.weight(row.remainingGrams)),
          h("td", { class: "num" }, row.spend === null ? "–" : format.money(row.spend)),
        ),
      ),
    ),
  );
}

/** The report as a document fragment of plain elements; text is always set as text. */
export function reportElement(
  report: InventoryReport,
  format: ReportFormat,
  id: string,
): HTMLElement {
  return h(
    "section",
    { id, class: "report-sheet", "aria-label": "Inventory report" },
    h("h1", {}, "SpoolSync inventory report"),
    h(
      "p",
      { class: "notes" },
      `Generated ${report.generatedAt.slice(0, 10)} from ${report.services.join(", ") || "no services"}.`,
    ),
    h("h2", {}, "Summary"),
    h(
      "dl",
      {},
      ...summaryLines(report, format).flatMap(([name, value]) => [
        h("dt", {}, name),
        h("dd", {}, value),
      ]),
    ),
    h("h2", {}, "By material"),
    groupTable("Remaining filament by material", "Material", report.byMaterial, format),
    h("h2", {}, "By brand"),
    groupTable("Remaining filament by brand", "Brand", report.byBrand, format),
    h("h2", {}, "Running low"),
    report.low.length
      ? h(
          "table",
          {},
          h("caption", { class: "sr-only" }, "Spools running low"),
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "Spool"),
              h("th", { scope: "col" }, "Brand"),
              h("th", { scope: "col", class: "num" }, "Left"),
              h("th", { scope: "col", class: "num" }, "Percent"),
              h("th", { scope: "col" }, "Location"),
            ),
          ),
          h(
            "tbody",
            {},
            ...report.low.map((row) =>
              h(
                "tr",
                {},
                h("th", { scope: "row" }, row.label),
                h("td", {}, row.brand),
                h("td", { class: "num" }, format.weight(row.remainingGrams)),
                h("td", { class: "num" }, row.percent === null ? "–" : `${row.percent}%`),
                h("td", {}, row.location ?? ""),
              ),
            ),
          ),
        )
      : h("p", {}, "Nothing is running low."),
    h("ul", { class: "notes" }, ...reportNotes(report).map((note) => h("li", {}, note))),
  );
}

/** A complete HTML document for the download; the content is serialized from escaped DOM text. */
export function reportDocument(sheet: HTMLElement): string {
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SpoolSync inventory report</title><style>${DOWNLOAD_STYLE}</style></head><body>${sheet.outerHTML}</body></html>\n`;
}
