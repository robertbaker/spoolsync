import { navLinks } from "~/config/navigation";
import { t } from "~/lib/i18n";
import { backupFilename, createBackup } from "~/lib/saved-data";
import { SIDEBAR_TOGGLE_EVENT } from "~/lib/sidebar";

import { showToast } from "../dom";
import { download } from "../sync/presentation";
import type { PaletteItem } from "./items";

const here = () => location.pathname.replace(/\/+$/, "") || "/";

function clickVisible(selector: string): boolean {
  const target = document.querySelector<HTMLElement>(selector);
  if (!target || target.closest("[hidden]") || (target as HTMLButtonElement).disabled) return false;
  target.click();
  return true;
}

/** Whether a page control exists and is currently usable (hidden buttons are not offered). */
function available(selector: string): boolean {
  const target = document.querySelector<HTMLElement>(selector);
  return Boolean(target && !target.closest("[hidden]") && !(target as HTMLButtonElement).disabled);
}

function pageItems(): PaletteItem[] {
  const links = [...navLinks, { href: "/credits", label: t("palette.page.credits") }];
  return links.map((link) => ({
    id: `page:${link.href}`,
    group: "Pages" as const,
    title: t("palette.go", { page: link.label }),
    subtitle: link.href === here() ? t("palette.here") : undefined,
    keywords: `page open ${link.href}`,
    run: () => {
      if (link.href !== here()) location.assign(link.href);
    },
  }));
}

function actionItems(): PaletteItem[] {
  const items: PaletteItem[] = [];
  const add = (item: Omit<PaletteItem, "group">) => items.push({ group: "Actions", ...item });
  if (available("[data-theme-toggle]"))
    add({
      id: "action:theme",
      title: t("palette.theme"),
      keywords: "appearance mode dark light color",
      aliases: ["dark mode", "light mode", "night mode", "theme"],
      run: () => void clickVisible("[data-theme-toggle]"),
    });
  if (document.getElementById("app-sidebar"))
    add({
      id: "action:sidebar",
      title: "Toggle sidebar",
      subtitle: "Ctrl+B",
      keywords: "navigation menu collapse expand rail drawer side panel",
      aliases: ["sidebar", "collapse sidebar", "expand sidebar", "navigation", "menu"],
      run: () => document.dispatchEvent(new Event(SIDEBAR_TOGGLE_EVENT)),
    });
  if (available("[data-open-shortcuts]"))
    add({
      id: "action:shortcuts",
      title: t("palette.shortcuts"),
      keywords: "help keys hotkeys",
      aliases: ["hotkeys", "keys", "key bindings"],
      run: () => void clickVisible("[data-open-shortcuts]"),
    });
  if (available("[data-open-saved-data]")) {
    add({
      id: "action:saved",
      title: t("palette.saved"),
      keywords: "preferences storage forget export import display units currency",
      aliases: ["settings", "preferences", "forget data", "privacy"],
      run: () => void clickVisible("[data-open-saved-data]"),
    });
    add({
      id: "action:language",
      title: t("palette.language"),
      subtitle: t("palette.language.sub"),
      keywords:
        "language locale translation english german deutsch spanish espanol french francais dutch nederlands",
      aliases: ["language", "locale", "translate", "sprache", "idioma", "langue", "taal"],
      run: () => void clickVisible("[data-open-saved-data]"),
    });
  }
  if (available("[data-open-changelog]"))
    add({
      id: "action:changelog",
      title: t("palette.changelog"),
      keywords: "release notes version updates",
      aliases: ["release notes", "whats new", "updates", "version"],
      run: () => void clickVisible("[data-open-changelog]"),
    });
  add({
    id: "action:backup",
    title: "Download a backup of saved settings",
    subtitle: "Never includes connections or tokens",
    keywords: "export settings preferences views file history watchlist",
    aliases: ["backup", "export settings", "save settings"],
    run: () => {
      try {
        download(backupFilename(new Date()), createBackup(), "application/json");
      } catch {
        showToast("Could not create the backup", "error");
      }
    },
  });
  return items;
}

/** Everything the palette can do right now. Actions depend on what the current page offers. */
export function buildItems(): PaletteItem[] {
  return [...pageItems(), ...actionItems()];
}
