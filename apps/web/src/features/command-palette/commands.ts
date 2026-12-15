import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
import { spoolItems, type PaletteItem } from "@spoolsync/web-shared/features/command-palette/items";
import type { MessageKey } from "@spoolsync/web-shared/i18n";

import { tr } from "../../i18n";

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
  reveal(route: string, targetId: string): void;
  weightUnit: "g" | "oz";
  toggleUnits(): void;
  downloadCombined(): void;
  showShortcuts(): void;
  startTour(): void;
  openSetup(): void;
  openAssistant?(): void;
  install(): void;
  update(): void;
  openLink(url: string): void;
}

export const WEBSITE_URL = "https://www.spoolsync.com/";
export const CLI_DOCS_URL = "https://www.spoolsync.com/cli";

/** Commands that open one screen section: its route, and the id of its heading. */
const SECTIONS = [
  {
    id: "preferences",
    title: "app.palette.preferences",
    route: "settings",
    target: "preferences-title",
    keywords: "units grams ounces currency price language",
  },
  {
    id: "theme",
    title: "palette.theme",
    route: "settings",
    target: "appearance-title",
    keywords: "dark light appearance accent color",
  },
  {
    id: "saved",
    title: "palette.saved",
    route: "settings",
    target: "saved-data-title",
    keywords: "forget storage privacy",
  },
  {
    id: "changelog",
    title: "palette.changelog",
    route: "settings",
    target: "changelog-title",
    keywords: "release notes new version",
  },
  {
    id: "reorder",
    title: "app.palette.reorder",
    route: "tools",
    target: "reorder-title",
    keywords: "buy shopping low running out",
    needsInventory: true,
  },
  {
    id: "cleanup",
    title: "palette.cleanup",
    route: "tools",
    target: "cleanup-heading",
    keywords: "normalize brands materials notes",
    needsInventory: true,
  },
  {
    id: "reference",
    title: "app.palette.reference",
    route: "tools",
    target: "reference-heading",
    keywords: "catalog colors temperatures density",
    needsInventory: true,
  },
  {
    id: "report",
    title: "palette.report",
    route: "insights",
    target: "insights-report-title",
    keywords: "print export html markdown csv",
    needsInventory: true,
  },
  {
    id: "since-visit",
    title: "app.palette.sinceVisit",
    route: "insights",
    target: "insights-changes-title",
    keywords: "changes history difference",
    needsInventory: true,
  },
] as const satisfies ReadonlyArray<{
  id: string;
  title: MessageKey;
  route: string;
  target: string;
  keywords: string;
  needsInventory?: boolean;
}>;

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
    title: tr("palette.go", { page: destination.label }),
    subtitle: destination.id === context.current ? tr("palette.here") : undefined,
    keywords: `page open screen ${KEYWORDS[destination.id] ?? ""}`,
    run: () => context.navigate(`#/${destination.id}`),
  }));
  pages.push({
    id: "page:load",
    group: "Pages",
    title: tr("app.page.load"),
    subtitle: context.current === "load" ? tr("palette.here") : undefined,
    keywords: `load import export file drop connect ${SOURCE_IDS.map((id) => `${id} ${SOURCE_LABELS[id]}`).join(" ")}`,
    aliases: ["Load inventories"],
    run: () => context.navigate("#/load"),
  });
  if (context.loadedCount > 0)
    pages.push({
      id: "page:apply",
      group: "Pages",
      title: tr("app.page.apply"),
      subtitle: tr("app.palette.apply.sub"),
      keywords: "apply write download export plan",
      run: () => context.navigate("#/apply"),
    });

  const actions: PaletteItem[] = [
    {
      id: "action:assistant",
      group: "Actions",
      title: tr("app.ai.openFab"),
      subtitle: "Alt+A",
      keywords: "ai chat assistant help copilot",
      run: () => context.openAssistant?.(),
    },
    {
      id: "action:shortcuts",
      group: "Actions",
      title: tr("palette.shortcuts"),
      subtitle: "?",
      keywords: "keys hotkeys help",
      run: context.showShortcuts,
    },
    {
      id: "action:tour",
      group: "Actions",
      title: tr("app.shell.tour"),
      keywords: "guide walkthrough help introduction",
      run: context.startTour,
    },
    {
      id: "action:setup",
      group: "Actions",
      title: tr("palette.setup"),
      subtitle: tr("palette.setup.sub"),
      keywords: "first run wizard getting started help export",
      run: context.openSetup,
    },
  ];
  const unitKey = (unit: "g" | "oz") =>
    tr(unit === "g" ? "palette.unit.grams" : "palette.unit.ounces");
  actions.push({
    id: "action:units",
    group: "Actions",
    title: tr("palette.units", { unit: unitKey(context.weightUnit === "g" ? "oz" : "g") }),
    subtitle: tr("palette.units.current", { unit: unitKey(context.weightUnit) }),
    keywords: "units weight grams ounces oz g metric imperial",
    run: context.toggleUnits,
  });
  if (context.loadedCount > 0)
    actions.push(
      {
        id: "action:download-combined",
        group: "Actions",
        title: tr("palette.combined"),
        keywords: "export download csv inventory",
        run: context.downloadCombined,
      },
      {
        id: "action:weigh-in",
        group: "Actions",
        title: tr("app.palette.weighIn"),
        keywords: "scale tare remaining filament left weight calculator",
        run: () => context.reveal("workshop", "workshop-spool-search"),
      },
    );
  if (context.installAvailable)
    actions.push({
      id: "action:install",
      group: "Actions",
      title: tr("app.palette.install"),
      keywords: "pwa offline home screen desktop",
      run: context.install,
    });
  if (context.updateWaiting)
    actions.push({
      id: "action:update",
      group: "Actions",
      title: tr("app.palette.update"),
      keywords: "new version refresh",
      run: context.update,
    });
  for (const section of SECTIONS) {
    if ("needsInventory" in section && context.loadedCount === 0) continue;
    actions.push({
      id: `action:${section.id}`,
      group: "Actions",
      title: tr(section.title),
      keywords: section.keywords,
      run: () => context.reveal(section.route, section.target),
    });
  }
  actions.push(
    {
      id: "action:website",
      group: "Actions",
      title: tr("app.palette.website"),
      subtitle: tr("app.palette.newTab"),
      keywords: "resources guides help docs",
      run: () => context.openLink(WEBSITE_URL),
    },
    {
      id: "action:cli",
      group: "Actions",
      title: tr("app.palette.cli"),
      subtitle: tr("app.palette.newTab"),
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
