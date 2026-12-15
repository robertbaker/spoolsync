import { PALETTE_STORAGE_KEY, THEME_STORAGE_KEY, applySavedAppearance } from "./theme-settings";

/**
 * Applies the saved theme and accent palette as soon as this module is evaluated. Import it first
 * in `main.ts` so the choice is on `<html>` before the app mounts; the CSP has no room for an
 * inline script in `index.html`. It also follows changes made in another tab of this app.
 */
applySavedAppearance();

window.addEventListener("storage", (event: StorageEvent) => {
  if (event.key === null || event.key === THEME_STORAGE_KEY || event.key === PALETTE_STORAGE_KEY)
    applySavedAppearance();
});
