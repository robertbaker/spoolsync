import { isProviderId, sanitizeReferenceSettings } from "@spoolsync/core/core/reference";
import { isLowStockPercent, sanitizeLowStockOverrides } from "@spoolsync/core/core/stock";
import { isPaletteId } from "@spoolsync/web-shared/features/theme/accent-palettes";
import { sanitizeDisplaySettings } from "@spoolsync/web-shared/features/units/units";
import { sanitizeTares } from "@spoolsync/web-shared/features/weigh-in/saved-tares";
import { isLocale } from "@spoolsync/web-shared/i18n";

import { sanitizeHealthHistory } from "../insights/health-history-storage";
import { sanitizeWatchlist } from "../insights/snapshot-storage";
import { sanitizeStockHistory } from "../insights/stock-history-storage";
import { sanitizeViews } from "../inventory/saved-views";
import { isDefaultColumns, sanitizeColumns } from "../inventory/table-columns";
import { sanitizeColumnMaps } from "../sources/column-map-storage";
import { sanitizeFileHistory } from "../sources/file-history-storage";
import { WORKSHOP_LABEL_SELECTIONS } from "../workshop/label-options";
import { LABEL_PRESETS, LABEL_SELECTIONS } from "../workshop/labels";
import { SAVED_GROUPS } from "./groups";
import { sanitizePreferences } from "./preferences";
import { THEME_STORAGE_KEY } from "./theme-settings";

/** The rules for what may move between browsers, shared by settings export and backups. */

export const EXPORT_FORMAT = "spoolsync-settings";
export const EXPORT_VERSION = 1;
/** The groups that are safe and useful to carry over. Connections hold credentials and stay put. */
const PORTABLE_GROUPS = ["preferences", "files", "watchlist", "history", "answers"] as const;

const CHART_VIEWS = ["service", "material", "brand", "color", "location"];
const COST_VIEWS = ["service", "material", "vendor"];

const isStringList = (value: unknown, maxItems = 500, maxItemLength = 200): value is string[] =>
  Array.isArray(value) &&
  value.length <= maxItems &&
  value.every((item) => typeof item === "string" && item.length <= maxItemLength);

/** Whether a stored value has the shape its key expects, so an imported file cannot plant junk. */
export function isValidEntry(key: string, text: string): boolean {
  try {
    switch (key) {
      case "spoolsync:prefs": {
        const clean = sanitizePreferences(JSON.parse(text));
        return Object.keys(clean).length > 0;
      }
      case "spoolsync:palette":
        return isPaletteId(text) && text !== "filament";
      case "spoolsync:file-history":
        return Object.keys(sanitizeFileHistory(JSON.parse(text))).length > 0;
      case "spoolsync:watchlist":
        return sanitizeWatchlist(JSON.parse(text)).length > 0;
      case "spoolsync:low-stock-percent":
        return isLowStockPercent(Number(text));
      case "spoolsync:low-stock-rules": {
        const clean = sanitizeLowStockOverrides(JSON.parse(text));
        return Object.values(clean).some((scope) => Object.keys(scope).length > 0);
      }
      case "spoolsync:display": {
        const clean = sanitizeDisplaySettings(JSON.parse(text));
        return clean.weightUnit !== "g" || clean.currency !== "";
      }
      case "spoolsync:setup-dismissed":
        return text === "1";
      case "spoolsync:sidebar":
        return text === "collapsed" || text === "expanded";
      case "spoolsync:weigh-in":
        return Object.keys(sanitizeTares(JSON.parse(text))).length > 0;
      case "spoolsync:open-panels":
      case "spoolsync:recent-sources":
      case "spoolsync:palette-recent":
        return isStringList(JSON.parse(text), 50, 100);
      case "spoolsync:chart-view":
        return CHART_VIEWS.includes(text);
      case "spoolsync:chart-table-open":
      case "spoolsync:trend-table-open":
      case "spoolsync:cost-table-open":
        return text === "0" || text === "1";
      case "spoolsync:cost-view":
        return COST_VIEWS.includes(text);
      case "spoolsync:stock-history":
        return Object.keys(sanitizeStockHistory(JSON.parse(text))).length > 0;
      case "spoolsync:health-history":
        return sanitizeHealthHistory(JSON.parse(text)).length > 0;
      case "spoolsync:language":
        return isLocale(text) && text !== "en";
      case "spoolsync:table-columns": {
        const value: unknown = JSON.parse(text);
        return Array.isArray(value) && !isDefaultColumns(sanitizeColumns(value));
      }
      case "spoolsync:column-maps":
        return Object.keys(sanitizeColumnMaps(JSON.parse(text))).length > 0;
      case "spoolsync:label-options": {
        const value = JSON.parse(text) as { preset?: unknown; selection?: unknown };
        return (
          LABEL_PRESETS.some((preset) => preset.id === value.preset) &&
          (LABEL_SELECTIONS.some((selection) => selection.id === value.selection) ||
            WORKSHOP_LABEL_SELECTIONS.some((selection) => selection === value.selection))
        );
      }
      case THEME_STORAGE_KEY:
        return text === "light" || text === "dark";
      case "spoolsync:saved-views":
        return sanitizeViews(JSON.parse(text)).length > 0;
      case "spoolsync:cleanup-settings":
        return isStringList((JSON.parse(text) as { enabled?: unknown }).enabled, 50, 100);
      case "spoolsync:reference-settings": {
        const value = JSON.parse(text) as { providerId?: unknown; policy?: unknown };
        return (
          isProviderId(value.providerId) &&
          sanitizeReferenceSettings(value).providerId === value.providerId
        );
      }
      case "spoolsync:match-decisions": {
        const value = JSON.parse(text) as { confirmed?: unknown; rejected?: unknown };
        return isStringList(value.confirmed, 2000, 200) && isStringList(value.rejected, 2000, 200);
      }
      default:
        return false;
    }
  } catch {
    return false;
  }
}

/** Kept on the device: no backup carries them, so a replace-restore must not remove them. */
const DEVICE_ONLY_KEYS: ReadonlySet<string> = new Set([
  "spoolsync:last-seen-version",
  "spoolsync:changelog-cache",
  "spoolsync:changelog-read",
]);

export const portableKeys = () =>
  SAVED_GROUPS.filter((group) => (PORTABLE_GROUPS as readonly string[]).includes(group.id)).flatMap(
    (group) => group.keys,
  );

/**
 * Every portable value currently saved and valid, plus the saved keys left out because they are
 * not.
 */
export function collectPortableEntries(storage: Storage | null): {
  entries: Record<string, string>;
  skipped: string[];
} {
  const entries: Record<string, string> = {};
  const skipped: string[] = [];
  if (storage)
    for (const key of portableKeys()) {
      const value = storage.getItem(key);
      if (value === null) continue;
      if (isValidEntry(key, value)) entries[key] = value;
      else skipped.push(key);
    }
  return { entries, skipped };
}

/** Applies validated portable values without leaving a half-restored settings set on failure. */
export function writePortableEntries(
  storage: Storage,
  entries: ReadonlyMap<string, string>,
  replace: boolean,
  subject: "backup" | "settings export",
): string[] {
  const keys = replace
    ? portableKeys().filter((key) => entries.has(key) || !DEVICE_ONLY_KEYS.has(key))
    : [...entries.keys()];
  const previous = new Map(keys.map((key) => [key, storage.getItem(key)]));
  const removed: string[] = [];
  try {
    if (replace)
      for (const key of keys)
        if (!entries.has(key) && previous.get(key) !== null) {
          storage.removeItem(key);
          removed.push(key);
        }
    for (const [key, value] of entries) storage.setItem(key, value);
  } catch {
    // Undo only what this call changed, one key at a time: a key that was never touched must not be
    // removed first, or storage that keeps refusing writes would lose it too. New keys go first so
    // the space they took is free again before the earlier values are written back.
    let restored = true;
    const undo = (key: string, value: string | null): void => {
      try {
        if (storage.getItem(key) === value) return;
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch {
        restored = false;
      }
    };
    for (const [key, value] of previous) if (value === null) undo(key, value);
    for (const [key, value] of previous) if (value !== null) undo(key, value);
    throw new Error(
      `Browser storage refused the ${subject}. It may be full or blocked.${restored ? " No settings were changed." : " Some previous settings may not have been restored."}`,
    );
  }
  return removed;
}

/** Bounds that keep a hostile or damaged file from filling browser storage. */
export const BACKUP_LIMITS = { entries: 60, entryBytes: 1_000_000, totalBytes: 4_000_000 } as const;
