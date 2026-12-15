import {
  PALETTES,
  PALETTE_STORAGE_KEY,
  isPaletteId,
  type PaletteId,
} from "@spoolsync/web-shared/features/theme/accent-palettes";

/**
 * Light, dark, or follow the system. Uses the website's storage key and values, so a settings
 * export from either place means the same thing. `system` is the default and is not stored.
 */
/** Fired on `window` when the sidebar or Settings changes the look, so the other one catches up. */
export const APPEARANCE_CHANGED_EVENT = "spoolsync:appearance-changed";
export const THEME_STORAGE_KEY = "color-theme";
export const THEME_MODES = ["system", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: "Match system",
  light: "Light",
  dark: "Dark",
};

export { PALETTES, PALETTE_STORAGE_KEY, isPaletteId, type PaletteId };

export function isThemeMode(value: unknown): value is ThemeMode {
  return THEME_MODES.includes(value as ThemeMode);
}

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem" | "removeItem">;

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The saved theme, or `system` when nothing valid is stored or storage is blocked. */
export function readTheme(storage: Reader | null = defaultStorage()): ThemeMode {
  try {
    const stored = storage?.getItem(THEME_STORAGE_KEY);
    return isThemeMode(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/** The saved accent palette, or the default `filament`. */
export function readPaletteChoice(storage: Reader | null = defaultStorage()): PaletteId {
  try {
    const stored = storage?.getItem(PALETTE_STORAGE_KEY);
    return isPaletteId(stored) ? stored : "filament";
  } catch {
    return "filament";
  }
}

/** Sets or clears `data-theme`; `system` leaves the `prefers-color-scheme` rules in charge. */
export function applyTheme(
  mode: ThemeMode,
  root: Pick<Element, "setAttribute" | "removeAttribute">,
): void {
  if (mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
}

/** Sets or clears `data-palette`; the default palette needs no attribute. */
export function applyPaletteChoice(
  id: PaletteId,
  root: Pick<Element, "setAttribute" | "removeAttribute">,
): void {
  if (id === "filament") root.removeAttribute("data-palette");
  else root.setAttribute("data-palette", id);
}

/** Remembers a choice; a default value removes the key. Returns false when storage refused. */
function persist(storage: Writer | null, key: string, value: string | null): boolean {
  if (!storage) return false;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function saveTheme(mode: ThemeMode, storage: Writer | null = defaultStorage()): boolean {
  return persist(storage, THEME_STORAGE_KEY, mode === "system" ? null : mode);
}

export function savePaletteChoice(
  id: PaletteId,
  storage: Writer | null = defaultStorage(),
): boolean {
  return persist(storage, PALETTE_STORAGE_KEY, id === "filament" ? null : id);
}

/** Applies the saved theme and palette to the document; safe to call before the app mounts. */
export function applySavedAppearance(
  root: Pick<Element, "setAttribute" | "removeAttribute"> = document.documentElement,
  storage: Reader | null = defaultStorage(),
): void {
  applyTheme(readTheme(storage), root);
  applyPaletteChoice(readPaletteChoice(storage), root);
}
