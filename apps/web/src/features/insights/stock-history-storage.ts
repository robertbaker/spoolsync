import { SOURCE_IDS, type SourceId } from "@spoolsync/core/core/model";
import type { StockHistory, StockPoint } from "@spoolsync/core/workflow";
import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";

const KEY = "spoolsync:stock-history";
/** Points kept per service; the oldest are dropped first, so the stored size stays bounded. */
export const MAX_HISTORY_POINTS = 120;
/** An unchanged total is not recorded again until this long has passed. */
const UNCHANGED_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** What was loaded at one moment. Totals only: never names, ids, or other spool details. */
export type { StockHistory, StockPoint };

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e9;

function sanitizePoints(raw: unknown): StockPoint[] {
  if (!Array.isArray(raw)) return [];
  const points = new Map<number, StockPoint>();
  for (const item of raw) {
    const point = item as Partial<StockPoint> | null;
    const time = typeof point?.at === "string" ? Date.parse(point.at) : NaN;
    if (
      point &&
      typeof point === "object" &&
      Number.isFinite(time) &&
      isCount(point.totalGrams) &&
      isCount(point.spoolCount)
    )
      points.set(time, {
        at: new Date(time).toISOString(),
        totalGrams: Math.round(point.totalGrams),
        spoolCount: Math.round(point.spoolCount),
      });
  }
  return [...points]
    .sort(([a], [b]) => a - b)
    .slice(-MAX_HISTORY_POINTS)
    .map(([, point]) => point);
}

/** Keeps only well-formed, time-ordered, size-capped points for known services. */
export function sanitizeStockHistory(raw: unknown): StockHistory {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: StockHistory = {};
  for (const source of SOURCE_IDS) {
    const points = sanitizePoints((raw as Record<string, unknown>)[source]);
    if (points.length) result[source] = points;
  }
  return result;
}

/** The history with a point added, or the same object when nothing changed lately. */
export function appendStockPoint(
  history: StockHistory,
  source: SourceId,
  point: StockPoint,
): StockHistory {
  const [clean] = sanitizePoints([point]);
  if (!clean) return history;
  const points = history[source] ?? [];
  const time = Date.parse(clean.at);
  const previous = points.findLast((point) => Date.parse(point.at) <= time);
  if (
    previous &&
    previous.totalGrams === clean.totalGrams &&
    previous.spoolCount === clean.spoolCount &&
    time - Date.parse(previous.at) < UNCHANGED_INTERVAL_MS
  )
    return history;
  return { ...history, [source]: sanitizePoints([...points, clean]) };
}

export function readStockHistory(): StockHistory {
  try {
    return sanitizeStockHistory(JSON.parse(read(local, KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function recordStockPoint(source: SourceId, point: StockPoint): void {
  const history = readStockHistory();
  const next = appendStockPoint(history, source, point);
  if (next !== history) write(local, KEY, JSON.stringify(next));
}

export function clearStockHistory(): void {
  write(local, KEY, null);
}
