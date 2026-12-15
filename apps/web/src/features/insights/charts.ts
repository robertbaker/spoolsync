import {
  SOURCE_IDS,
  SOURCE_LABELS,
  type LoadResult,
  type SourceId,
} from "@spoolsync/core/core/model";
import {
  costPerKg,
  remainingBy,
  summarizeInventory,
  trendChange,
  type CostGrouping,
  type StockPoint,
} from "@spoolsync/core/workflow";

import { tr, trDate, trNumber } from "../../i18n";

/** How numbers are written; injected so tests do not depend on the visitor's display settings. */
export interface ChartFormat {
  /** A weight in grams, with its unit ("1,250 g" or "44.1 oz"). */
  weight(grams: number): string;
  /** A weight in grams as a bare number in the display unit, for table cells. */
  weightValue(grams: number): string;
  /** The display unit's symbol, for table headings. */
  unit: string;
  money(amount: number): string;
}

/** One bar: its length, the value at its tip, a tooltip, and the name assistive technology reads. */
export interface ChartBar {
  label: string;
  /** Bar length as a percentage of the track. */
  widthPercent: number;
  valueText: string;
  description: string;
  tooltip: string;
}

/** One grouping of a bar chart, with everything needed to draw it and its table. */
export interface ChartView<Id extends string = string> {
  id: Id;
  /** The switcher button text, such as "By material". */
  label: string;
  title: string;
  subtitle: string;
  bars: ChartBar[];
  table: { caption: string; headings: string[]; rows: string[][] };
}

export type RemainingView = "service" | "material" | "brand" | "color" | "location";

type Decisions = Parameters<typeof remainingBy>[2];

/** The switcher text of each grouping; the same words as the saved-view groupings. */
const GROUPING_LABEL = {
  service: "views.group.source",
  material: "views.group.material",
  brand: "views.group.vendor",
  color: "app.chart.group.color",
  location: "views.group.location",
} as const;

/** Bar width against the largest value, with a sliver kept visible for any value above zero. */
export function barWidth(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.max((value / max) * 100, 1.5);
}

interface RemainingDatum {
  label: string;
  grams: number;
  spools: number;
  /** Extra clause for the accessible description, such as spools without a weight. */
  note?: string;
}

function byService(inventories: readonly LoadResult[]): RemainingDatum[] {
  const bySource = new Map(inventories.map((inventory) => [inventory.source, inventory] as const));
  return SOURCE_IDS.flatMap((source: SourceId) => {
    const inventory = bySource.get(source);
    if (!inventory) return [];
    const summary = summarizeInventory(inventory);
    return [
      {
        label: SOURCE_LABELS[source],
        grams: summary.remainingGrams,
        spools: summary.spools,
        ...(summary.unknownWeights
          ? {
              note: tr("app.chart.unweighed", { count: summary.unknownWeights }),
            }
          : {}),
      },
    ];
  }).toSorted((a, b) => b.grams - a.grams || a.label.localeCompare(b.label));
}

/** A grouping is worth a chart only when at least two of its bars have filament to compare. */
const comparable = (data: readonly { grams: number }[]) =>
  data.filter((datum) => datum.grams > 0).length >= 2;

/**
 * Remaining filament by service, material, brand, color family, and location, keeping only the
 * groupings with at least two things to compare. All but the service view count a spool linked
 * across services once (honouring saved match answers); the service view cannot, and its subtitle
 * says so.
 */
export function remainingViews(
  inventories: readonly LoadResult[],
  decisions: Decisions,
  format: ChartFormat,
): ChartView<RemainingView>[] {
  const grouped = (field: "material" | "vendor" | "color" | "location") => {
    const breakdown = remainingBy(field, inventories, decisions);
    return {
      duplicatesRemoved: breakdown.duplicatesRemoved,
      data: breakdown.rows.map((row) => ({
        label: row.material,
        grams: row.grams,
        spools: row.spools,
      })),
    };
  };
  const sources: Record<RemainingView, { data: RemainingDatum[]; duplicatesRemoved: number }> = {
    service: { data: byService(inventories), duplicatesRemoved: 0 },
    material: grouped("material"),
    brand: grouped("vendor"),
    color: grouped("color"),
    location: grouped("location"),
  };
  return (["service", "material", "brand", "color", "location"] as const).flatMap((id) => {
    const { data, duplicatesRemoved } = sources[id];
    if (!comparable(data)) return [];
    const total = data.reduce((sum, datum) => sum + datum.grams, 0);
    const max = Math.max(...data.map((datum) => datum.grams), 0);
    const share = (datum: RemainingDatum) => (total ? Math.round((datum.grams / total) * 100) : 0);
    const subtitle =
      id === "service"
        ? tr("app.chart.subtitleServices", { weight: format.weight(total) })
        : duplicatesRemoved
          ? tr("app.chart.subtitleLinked", {
              weight: format.weight(total),
              count: duplicatesRemoved,
            })
          : tr("app.chart.subtitleTotal", { weight: format.weight(total) });
    const title = tr(`app.chart.remaining.${id}`);
    return [
      {
        id,
        label: tr(GROUPING_LABEL[id]),
        title,
        subtitle,
        bars: data.map((datum) => ({
          label: datum.label,
          widthPercent: barWidth(datum.grams, max),
          valueText: format.weight(datum.grams),
          description:
            tr("app.chart.bar", {
              label: datum.label,
              weight: format.weight(datum.grams),
              count: datum.spools,
              share: share(datum),
            }) + (datum.note ? `; ${datum.note}` : ""),
          tooltip: tr("app.chart.tooltip", {
            label: datum.label,
            weight: format.weight(datum.grams),
            share: share(datum),
          }),
        })),
        table: {
          caption: title,
          headings: [
            tr(`app.chart.col.${id}`),
            tr("app.chart.col.spools"),
            tr("app.chart.col.remaining", { unit: format.unit }),
            tr("app.chart.col.share"),
          ],
          rows: data.map((datum) => [
            datum.label,
            trNumber(datum.spools),
            format.weightValue(datum.grams),
            tr("app.inv.percent", { percent: share(datum) }),
          ]),
        },
      },
    ];
  });
}

/** Each cost grouping and the chart grouping whose words it shares. */
const COST_VIEWS: ReadonlyArray<{ id: CostGrouping; as: "service" | "material" | "brand" }> = [
  { id: "service", as: "service" },
  { id: "material", as: "material" },
  { id: "vendor", as: "brand" },
];

/**
 * Cost per kilogram for the spools whose service records a price, by service, material, and brand.
 * Prices are shown as stored, without currency conversion. Empty when nothing carries a price.
 */
export function costViews(
  inventories: readonly LoadResult[],
  decisions: Decisions,
  format: ChartFormat,
): ChartView<CostGrouping>[] {
  return COST_VIEWS.flatMap(({ id, as }) => {
    const { rows, unpriced, totalSpools } = costPerKg(id, inventories, decisions);
    if (!rows.length) return [];
    const max = Math.max(...rows.map((row) => row.costPerKg), 0);
    const kilograms = (value: number) => trNumber(value, { maximumFractionDigits: 2 });
    const title = tr(`app.chart.cost.${as}`);
    return [
      {
        id,
        label: tr(GROUPING_LABEL[as]),
        title,
        subtitle: `${tr("app.chart.cost.subtitle")} ${
          unpriced
            ? tr("app.chart.cost.leftOut", { count: unpriced, total: totalSpools })
            : tr("app.chart.cost.all")
        }`,
        bars: rows.map((row) => ({
          label: row.label,
          widthPercent: barWidth(row.costPerKg, max),
          valueText: format.money(row.costPerKg),
          description: tr("app.chart.cost.bar", {
            label: row.label,
            cost: format.money(row.costPerKg),
            count: row.spools,
            price: format.money(row.totalPrice),
            kilograms: kilograms(row.kilograms),
          }),
          tooltip: tr("app.chart.cost.tooltip", {
            label: row.label,
            cost: format.money(row.costPerKg),
            count: row.spools,
          }),
        })),
        table: {
          caption: title,
          headings: [
            tr(`app.chart.col.${as}`),
            tr("app.chart.col.priced"),
            tr("app.chart.col.totalPrice"),
            tr("app.chart.col.fullWeight"),
            tr("app.chart.col.costPerKg"),
          ],
          rows: rows.map((row) => [
            row.label,
            trNumber(row.spools),
            format.money(row.totalPrice),
            kilograms(row.kilograms),
            format.money(row.costPerKg),
          ]),
        },
      },
    ];
  });
}

/** The remembered view when it is still offered, otherwise the first one. */
export function chooseView<Id extends string>(
  views: readonly ChartView<Id>[],
  stored: string | null,
): ChartView<Id> | undefined {
  return views.find((view) => view.id === stored) ?? views[0];
}

const shortDay = (at: string, withYear = false) =>
  trDate(at, { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });

/** "1,200 g remaining now. Down 300 g since Nov 1.", or the plain total with nothing to compare. */
export function describeTrend(
  points: readonly StockPoint[],
  format: Pick<ChartFormat, "weight">,
): string {
  const last = points.at(-1);
  if (!last) return "";
  const change = trendChange(points);
  const weight = format.weight(last.totalGrams);
  if (change === null) return tr("app.chart.trend.last", { weight });
  const key = change === 0 ? "same" : change < 0 ? "down" : "up";
  return tr(`app.chart.trend.${key}`, {
    weight,
    change: format.weight(Math.abs(change)),
    date: shortDay(points[0]!.at),
  });
}

export interface TrendGeometry {
  width: number;
  height: number;
  /** SVG path data for the line. */
  path: string;
  points: Array<{ x: number; y: number; point: StockPoint }>;
  /** Horizontal grid lines at zero, half, and the top of the scale, in grams. */
  ticks: Array<{ y: number; grams: number }>;
  plot: { left: number; right: number; top: number; bottom: number };
  firstLabel: string;
  lastLabel: string;
}

/** Line chart coordinates on a zero-based scale, so a small change is never exaggerated. */
export function trendGeometry(
  points: readonly StockPoint[],
  width = 600,
  height = 210,
  pad = { left: 56, right: 14, top: 14, bottom: 30 },
): TrendGeometry {
  const times = points.map((point) => Date.parse(point.at));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const top = Math.max(...points.map((point) => point.totalGrams), 1);
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const x = (time: number) =>
    pad.left + (t1 === t0 ? plotWidth / 2 : ((time - t0) / (t1 - t0)) * plotWidth);
  const y = (value: number) => pad.top + plotHeight - (value / top) * plotHeight;
  const round = (value: number) => Math.round(value * 10) / 10;
  const coords = points.map((point, index) => ({
    x: round(x(times[index]!)),
    y: round(y(point.totalGrams)),
    point,
  }));
  const spansYears = new Date(t0).getFullYear() !== new Date(t1).getFullYear();
  return {
    width,
    height,
    path: coords.map(({ x: px, y: py }, index) => `${index ? "L" : "M"}${px} ${py}`).join(""),
    points: coords,
    ticks: [0, top / 2, top].map((grams) => ({ y: round(y(grams)), grams })),
    plot: {
      left: pad.left,
      right: width - pad.right,
      top: pad.top,
      bottom: height - pad.bottom,
    },
    firstLabel: points.length ? shortDay(points[0]!.at, spansYears) : "",
    lastLabel: points.length ? shortDay(points.at(-1)!.at, spansYears) : "",
  };
}
