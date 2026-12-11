import type { LoadResult } from "@spoolsync/core/core/model";

import { spoolItems, type PaletteItem } from "~/scripts/palette/items";

export type { PaletteItem };

export interface PaletteDestination {
  id: string;
  label: string;
}

/** What the palette may do; the shell supplies each action, so the list stays testable. */
export interface PaletteContext {
  destinations: readonly PaletteDestination[];
  /** The destination being shown, marked "You are here". */
  current: string;
  loadedCount: number;
  installAvailable: boolean;
  updateWaiting: boolean;
  navigate(hash: string): void;
  showShortcuts(): void;
  startTour(): void;
  openSetup(): void;
  install(): void;
  update(): void;
  openLink(url: string): void;
}

export const WEBSITE_URL = "https://www.spoolsync.com/";
export const CLI_DOCS_URL = "https://www.spoolsync.com/cli";

/** Hash route that opens one spool on Sync (`spoolKey` format, `source:sourceId`). */
export function spoolHash(key: string): string {
  return `#/review?${new URLSearchParams({ spool: key })}`;
}

const KEYWORDS: Readonly<Record<string, string>> = {
  inventory: "spools table list browse home",
  insights: "charts statistics stock trend",
  review: "sync compare differences matches merge review",
  tools: "health check quality cleanup reorder low stock",
  workshop: "labels drying weigh print utilities",
  settings: "preferences history storage backup transfer",
};

export function paletteCommands(context: PaletteContext): PaletteItem[] {
  const pages: PaletteItem[] = context.destinations.map((destination) => ({
    id: `page:${destination.id}`,
    group: "Pages",
    title: `Go to ${destination.label}`,
    subtitle: destination.id === context.current ? "You are here" : undefined,
    keywords: `page open screen ${KEYWORDS[destination.id] ?? ""}`,
    run: () => context.navigate(`#/${destination.id}`),
  }));
  pages.push({
    id: "page:load",
    group: "Pages",
    title: "Add sources",
    subtitle: context.current === "load" ? "You are here" : undefined,
    keywords: "load import export file drop connect spoolman bambuddy filamentdb tigertag",
    aliases: ["Load inventories"],
    run: () => context.navigate("#/load"),
  });
  if (context.loadedCount > 0)
    pages.push({
      id: "page:apply",
      group: "Pages",
      title: "Apply changes",
      subtitle: "Preview and write the plan",
      keywords: "apply write download export plan",
      run: () => context.navigate("#/apply"),
    });

  const actions: PaletteItem[] = [
    {
      id: "action:shortcuts",
      group: "Actions",
      title: "Show keyboard shortcuts",
      subtitle: "?",
      keywords: "keys hotkeys help",
      run: context.showShortcuts,
    },
    {
      id: "action:tour",
      group: "Actions",
      title: "Take a tour",
      keywords: "guide walkthrough help introduction",
      run: context.startTour,
    },
    {
      id: "action:setup",
      group: "Actions",
      title: "Open the setup guide",
      subtitle: "Where to find each app's export",
      keywords: "first run wizard getting started help export",
      run: context.openSetup,
    },
  ];
  if (context.installAvailable)
    actions.push({
      id: "action:install",
      group: "Actions",
      title: "Install SpoolSync as an app",
      keywords: "pwa offline home screen desktop",
      run: context.install,
    });
  if (context.updateWaiting)
    actions.push({
      id: "action:update",
      group: "Actions",
      title: "Reload to update SpoolSync",
      keywords: "new version refresh",
      run: context.update,
    });
  actions.push(
    {
      id: "action:website",
      group: "Actions",
      title: "Open the SpoolSync website",
      subtitle: "Opens in a new tab",
      keywords: "resources guides help docs",
      run: () => context.openLink(WEBSITE_URL),
    },
    {
      id: "action:cli",
      group: "Actions",
      title: "Read the CLI documentation",
      subtitle: "Opens in a new tab",
      keywords: "command line terminal automation docs",
      run: () => context.openLink(CLI_DOCS_URL),
    },
  );
  return [...pages, ...actions];
}

/** One entry per loaded spool; choosing one opens it on Sync. */
export function paletteSpools(
  inventories: Iterable<LoadResult>,
  navigate: (hash: string) => void,
): PaletteItem[] {
  return spoolItems(inventories, (key) => navigate(spoolHash(key)));
}
