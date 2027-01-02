import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
import { spoolKey } from "@spoolsync/core/workflow";
import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";

import { tr, trNumber } from "../../i18n";

/** When each spool was last dried, as a local calendar day. */
export const DRYING_LOG_KEY = "spoolsync:drying-log";
/** Upper bound on remembered spools, so damaged storage cannot grow without limit. */
export const MAX_DRYING_LOG = 2000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

/** API inventories can reuse native spool IDs on different servers or accounts. */
export function dryingSpoolKey(
  spool: Pick<CommonSpool, "source" | "sourceId">,
  inventory: Pick<LoadResult, "origin" | "connectionId"> | undefined,
): string {
  return inventory?.origin === "api"
    ? JSON.stringify([spool.source, inventory.connectionId ?? null, spool.sourceId])
    : spoolKey(spool);
}

function dayTimestamp(day: string): number | null {
  if (!DAY.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  const time = date.getTime();
  return Number.isFinite(time) && date.toISOString().slice(0, 10) === day ? time : null;
}

/** Keeps only `[spoolKey, "YYYY-MM-DD"]` entries with a real date, newest entries last. */
export function sanitizeDryingLog(raw: unknown): Map<string, string> {
  const log = new Map<string, string>();
  if (!Array.isArray(raw)) return log;
  for (const entry of raw) {
    if (!Array.isArray(entry)) continue;
    const [key, day] = entry as unknown[];
    if (typeof key !== "string" || !key || typeof day !== "string" || dayTimestamp(day) === null)
      continue;
    log.delete(key);
    log.set(key, day);
  }
  const extra = log.size - MAX_DRYING_LOG;
  return extra > 0 ? new Map([...log].slice(extra)) : log;
}

export function readDryingLog(): Map<string, string> {
  try {
    return sanitizeDryingLog(JSON.parse(read(local, DRYING_LOG_KEY) ?? "[]"));
  } catch {
    return new Map();
  }
}

function saveDryingLog(log: ReadonlyMap<string, string>): boolean {
  return write(local, DRYING_LOG_KEY, log.size ? JSON.stringify([...log]) : null);
}

/** Records a drying day for a spool. Returns the new log, or `null` when storage refuses it. */
export function markDried(key: string, day: string): Map<string, string> | null {
  if (!key || dayTimestamp(day) === null) return null;
  const log = readDryingLog();
  log.delete(key);
  log.set(key, day);
  const kept = sanitizeDryingLog([...log]);
  return saveDryingLog(kept) ? kept : null;
}

/** Forgets a spool's drying day. Returns the new log, or `null` when storage refuses it. */
export function forgetDried(key: string): Map<string, string> | null {
  const log = readDryingLog();
  if (!log.delete(key)) return log;
  return saveDryingLog(log) ? log : null;
}

/** The local calendar day of a moment, as `YYYY-MM-DD`. */
export function isoDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Whole days between a recorded day and today (local), never negative. */
export function daysSince(day: string, now: Date): number | null {
  const then = dayTimestamp(day);
  const today = dayTimestamp(isoDay(now));
  if (then === null || today === null) return null;
  return Math.max(0, Math.round((today - then) / MS_PER_DAY));
}

/** "Dried today", "Dried 3 days ago", or "No drying recorded". */
export function driedText(day: string | undefined, now: Date): string {
  const days = day === undefined ? null : daysSince(day, now);
  if (days === null) return tr("app.dry.none");
  if (days === 0) return tr("app.dry.driedToday");
  if (days === 1) return tr("app.dry.yesterday");
  return tr("app.dry.daysAgo", { days: trNumber(days) });
}
