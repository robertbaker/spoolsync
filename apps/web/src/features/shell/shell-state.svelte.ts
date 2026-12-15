import { isSetupDismissed, shouldAutoOpen } from "../onboarding/setup-steps";

/**
 * Which shell overlay is open and what the install/update/offline state is. The rail, the mobile
 * "More" menu, the palette, and the keyboard handler all read and set this one object, so none of
 * them needs a reference to another.
 */
export const shell = $state({
  paletteOpen: false,
  /** Text to start the palette with. */
  paletteQuery: "",
  shortcutsOpen: false,
  setupOpen: false,
  /** Index of the tour step being shown, or null when the tour is not running. */
  tourStep: null as number | null,
  installAvailable: false,
  updateWaiting: false,
  offline: false,
});

/** Install and update run through the PWA controller, which the status component owns. */
export const pwaActions = {
  install: () => {},
  update: () => {},
};

export function openPalette(query = ""): void {
  shell.paletteQuery = query;
  shell.paletteOpen = true;
}

export function startTour(): void {
  shell.paletteOpen = false;
  shell.shortcutsOpen = false;
  shell.setupOpen = false;
  shell.tourStep = 0;
}

export function openSetup(): void {
  shell.tourStep = null;
  shell.setupOpen = true;
}

/**
 * Offers the setup guide unprompted only to someone with nothing loaded who has not dismissed it,
 * never under browser automation, and not when a link brought them here for something else.
 */
export function autoOpenSetup(loadedCount: number): void {
  const search = location.hash.split("?")[1] ?? "";
  if (
    shouldAutoOpen({
      loadedCount,
      dismissed: isSetupDismissed(),
      search,
      automated: navigator.webdriver === true,
    })
  )
    openSetup();
}

export function openShortcuts(): void {
  shell.shortcutsOpen = true;
}

export function openExternal(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}
