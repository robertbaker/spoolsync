import { SERVICE_COUNT_WORD, SERVICE_VIEWS, joinNames } from "~/lib/services";

const apiWriteNames = joinNames(
  SERVICE_VIEWS.filter((service) => service.apiWriteInBrowser).map(
    (service) => service.connectionName,
  ),
);

export interface ShellTourStep {
  title: string;
  body: string;
  /** Hash route the step shows, without `#/`. */
  route: string;
  /**
   * Elements to highlight, best first; the first visible match wins. The shell marks its own
   * controls with `data-tour`, so the tour never depends on another screen's markup.
   */
  targets: readonly string[];
}

const nav = (id: string) => `[data-tour="nav-${id}"]`;
const MORE = '[data-tour="nav-more"]';

export const TOUR_STEPS: readonly ShellTourStep[] = [
  {
    title: "Welcome to SpoolSync",
    body: `Keep your filament inventories aligned across ${SERVICE_COUNT_WORD} tools. Everything runs in this browser tab, and nothing changes in a service until you apply or download updates.`,
    route: "inventory",
    targets: [nav("inventory")],
  },
  {
    title: "Add your sources",
    body: "Drop export files from any supported service, several at once, or connect to a service directly. SpoolSync works out which service each file belongs to.",
    route: "load",
    targets: ['[data-tour="sources"]'],
  },
  {
    title: "Browse your inventory",
    body: "Every loaded spool appears in one table. Search and filter it to find a spool quickly; press / to jump to the search field.",
    route: "inventory",
    targets: ["#main-content input[type=search]", nav("inventory")],
  },
  {
    title: "Sync and apply",
    body: `Confirm possible matches, then pick which value to keep for each difference. Apply writes the plan to ${apiWriteNames}, or downloads updated files for services that import them.`,
    route: "review",
    targets: [nav("review")],
  },
  {
    title: "Check inventory health",
    body: "Health finds missing weights, odd values, and spools running low, and lets you stage fixes in bulk before previewing them like any other change.",
    route: "tools",
    targets: [nav("tools")],
  },
  {
    title: "Insights and Workshop",
    body: "Insights charts your stock; Workshop holds the everyday utilities. On a phone they sit under More.",
    route: "insights",
    targets: [nav("insights"), MORE],
  },
  {
    title: "Settings stay in this browser",
    body: "Review sync history, saved rollbacks, and where your data is stored, or move your preferences to another browser.",
    route: "settings",
    targets: [nav("settings")],
  },
  {
    title: "Find anything fast",
    body: "Press Ctrl+K (Cmd+K on a Mac) to jump to a screen, run an action, or find a spool by name. Press ? for every shortcut.",
    route: "inventory",
    targets: ['[data-tour="palette"]', MORE],
  },
];

/** Keeps a step number inside the tour, or null to end it. */
export function tourStep(index: number): ShellTourStep | null {
  return Number.isInteger(index) ? (TOUR_STEPS[index] ?? null) : null;
}
