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

export type RemainingView = "service" | "material" | "brand";

type Decisions = Parameters<typeof remainingBy>[2];

const plural = (count: number, noun: string) =>
  `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

const capitalized = (text: string) => text.replace(/^./, (first) => first.toUpperCase());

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

const REMAINING_LABELS: Record<RemainingView, { label: string; noun: string }> = {
  service: { label: "By service", noun: "service" },
  material: { label: "By material", noun: "material" },
  brand: { label: "By brand", noun: "brand" },
};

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
              note: `${plural(summary.unknownWeights, "spool")} without a weight are not counted`,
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
 * Remaining filament by service, material, and brand, keeping only the groupings with at least two
 * things to compare. Material and brand count a spool linked across services once (honouring saved
 * match answers); the service view cannot, and its subtitle says so.
 */
export function remainingViews(
  inventories: readonly LoadResult[],
  decisions: Decisions,
  format: ChartFormat,
): ChartView<RemainingView>[] {
  const grouped = (field: "material" | "vendor") => {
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
  };
  return (["service", "material", "brand"] as const).flatMap((id) => {
    const { data, duplicatesRemoved } = sources[id];
    if (!comparable(data)) return [];
    const { label, noun } = REMAINING_LABELS[id];
    const total = data.reduce((sum, datum) => sum + datum.grams, 0);
    const max = Math.max(...data.map((datum) => datum.grams), 0);
    const share = (datum: RemainingDatum) => (total ? Math.round((datum.grams / total) * 100) : 0);
    const subtitle =
      id === "service"
        ? `${format.weight(total)} across the loaded services. A spool listed in several services counts in each.`
        : `${format.weight(total)} in total${duplicatesRemoved ? `. ${plural(duplicatesRemoved, "linked spool")} counted once.` : "."}`;
    return [
      {
        id,
        label,
        title: `Remaining filament by ${noun}`,
        subtitle,
        bars: data.map((datum) => ({
          label: datum.label,
          widthPercent: barWidth(datum.grams, max),
          valueText: format.weight(datum.grams),
          description:
            `${datum.label}: ${format.weight(datum.grams)} remaining across ${plural(datum.spools, "spool")}, ${share(datum)}% of the total` +
            (datum.note ? `; ${datum.note}` : ""),
          tooltip: `${datum.label}: ${format.weight(datum.grams)} (${share(datum)}%)`,
        })),
        table: {
          caption: `Remaining filament by ${noun}`,
          headings: [capitalized(noun), "Spools", `Remaining (${format.unit})`, "Share"],
          rows: data.map((datum) => [
            datum.label,
            datum.spools.toLocaleString(),
            format.weightValue(datum.grams),
            `${share(datum)}%`,
          ]),
        },
      },
    ];
  });
}

const COST_VIEWS: ReadonlyArray<{
  id: CostGrouping;
  label: string;
  noun: string;
}> = [
  { id: "service", label: "By service", noun: "service" },
  { id: "material", label: "By material", noun: "material" },
  { id: "vendor", label: "By brand", noun: "brand" },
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
  return COST_VIEWS.flatMap(({ id, label, noun }) => {
    const { rows, unpriced, totalSpools } = costPerKg(id, inventories, decisions);
    if (!rows.length) return [];
    const max = Math.max(...rows.map((row) => row.costPerKg), 0);
    const kilograms = (value: number) =>
      value.toLocaleString(undefined, { maximumFractionDigits: 2 });
    return [
      {
        id,
        label,
        title: `Cost per kilogram by ${noun}`,
        subtitle: `Total price over full weight, as recorded (no currency conversion; the symbol is only how amounts are displayed). ${
          unpriced
            ? `${plural(unpriced, "spool")} of ${totalSpools.toLocaleString()} without a price or full weight ${unpriced === 1 ? "is" : "are"} left out.`
            : "Every spool is included."
        }`,
        bars: rows.map((row) => ({
          label: row.label,
          widthPercent: barWidth(row.costPerKg, max),
          valueText: format.money(row.costPerKg),
          description: `${row.label}: ${format.money(row.costPerKg)} per kilogram across ${plural(row.spools, "priced spool")}, ${format.money(row.totalPrice)} for ${kilograms(row.kilograms)} kg`,
          tooltip: `${row.label}: ${format.money(row.costPerKg)} per kg (${plural(row.spools, "spool")})`,
        })),
        table: {
          caption: `Cost per kilogram by ${noun}`,
          headings: [
            capitalized(noun),
            "Priced spools",
            "Total price",
            "Full weight (kg)",
            "Cost per kg",
          ],
          rows: rows.map((row) => [
            row.label,
            row.spools.toLocaleString(),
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
  new Date(at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });

/** "1,200 g remaining now. Down 300 g since Nov 1.", or the plain total with nothing to compare. */
export function describeTrend(
  points: readonly StockPoint[],
  format: Pick<ChartFormat, "weight">,
): string {
  const last = points.at(-1);
  if (!last) return "";
  const change = trendChange(points);
  if (change === null) return `${format.weight(last.totalGrams)} remaining when last loaded.`;
  const direction =
    change === 0 ? "Unchanged" : `${change < 0 ? "Down" : "Up"} ${format.weight(Math.abs(change))}`;
  return `${format.weight(last.totalGrams)} remaining now. ${direction} since ${shortDay(points[0]!.at)}.`;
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
