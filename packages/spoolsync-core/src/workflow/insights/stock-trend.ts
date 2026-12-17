import type { SourceId } from "../../core/model";

/** What one stock-history sample represents; values stay in grams. */
export interface StockPoint {
  at: string;
  totalGrams: number;
  spoolCount: number;
}

export type StockHistory = Partial<Record<SourceId, StockPoint[]>>;

/**
 * The total across services at each moment any service was loaded: every service contributes its
 * most recent point at or before that moment, and none before its first. A spool listed in several
 * services counts in each, as in the by-service chart.
 */
export function combinedTrend(history: StockHistory): StockPoint[] {
  const moments = new Map<number, { at: string; readings: Map<string, StockPoint> }>();
  for (const [source, points] of Object.entries(history)) {
    if (!Array.isArray(points)) continue;
    for (const point of points) {
      const time = Date.parse(point.at);
      if (!Number.isFinite(time)) continue;
      const moment = moments.get(time) ?? { at: point.at, readings: new Map<string, StockPoint>() };
      moment.readings.set(source, point);
      moments.set(time, moment);
    }
  }

  const latest = new Map<string, StockPoint>();
  return [...moments]
    .sort(([a], [b]) => a - b)
    .map(([, { at, readings }]) => {
      for (const [source, point] of readings) latest.set(source, point);
      let totalGrams = 0;
      let spoolCount = 0;
      for (const point of latest.values()) {
        totalGrams += point.totalGrams;
        spoolCount += point.spoolCount;
      }
      return { at, totalGrams, spoolCount };
    });
}

/** Change between the first and last point, in grams, or `null` with fewer than two points. */
export function trendChange(points: readonly StockPoint[]): number | null {
  if (points.length < 2) return null;
  return points.at(-1)!.totalGrams - points[0]!.totalGrams;
}
