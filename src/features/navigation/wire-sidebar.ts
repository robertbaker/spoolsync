import { local, read, write } from "~/browser/storage-access";
import {
  SIDEBAR_KEY,
  SIDEBAR_TOGGLE_EVENT,
  hasUnreadChangelog,
  otherSidebarMode,
  parseSidebarMode,
  type SidebarMode,
} from "~/features/navigation/sidebar-state";

import { isTypingTarget } from "../keyboard-shortcuts/shortcuts";

/** Same key the changelog dialog writes when it is opened (see `changelog-dialog.ts`). */
const CHANGELOG_READ_KEY = "spoolsync:changelog-read";

const DESKTOP = "(min-width: 1024px)";
const TABLET = "(min-width: 768px)";

function applyMode(mode: SidebarMode): void {
  document.documentElement.dataset["sidebar"] = mode;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sb-collapse]")) {
    const expanded = mode === "expanded";
    button.setAttribute("aria-expanded", String(expanded));
    const label = expanded ? "Collapse sidebar" : "Expand sidebar";
    button.setAttribute("aria-label", label);
    button.title = `${label} (Ctrl+B)`;
  }
  syncBrand(mode);
}

/** On the desktop rail the logo expands the sidebar; elsewhere it stays the home link. */
function railActsAsExpand(): boolean {
  return (
    document.documentElement.dataset["sidebar"] === "collapsed" &&
    window.matchMedia(DESKTOP).matches
  );
}

function syncBrand(_mode: SidebarMode): void {
  const brand = document.querySelector<HTMLAnchorElement>(".sb-brand");
  if (!brand) return;
  if (railActsAsExpand()) {
    brand.setAttribute("aria-label", "Expand sidebar");
    brand.title = "Expand sidebar (Ctrl+B)";
  } else {
    brand.setAttribute("aria-label", "SpoolSync home");
    brand.title = "SpoolSync home";
  }
}

/** The mode the inline script in the layout head set before first paint, or the stored one. */
function currentMode(): SidebarMode {
  return parseSidebarMode(document.documentElement.dataset["sidebar"] ?? read(local, SIDEBAR_KEY));
}

/**
 * Wires the sidebar and bottom bar: collapse state, the phone drawer, the changelog badge and the
 * Ctrl/Cmd+B shortcut. Does nothing on pages without a sidebar. Call it before the other `wire*`
 * functions so the drawer closes before a dialog opens.
 */
export function wireSidebar(): void {
  const root = document.getElementById("app-sidebar");
  if (!root) return;
  const controller = new AbortController();
  const options = { signal: controller.signal };

  // ---- Collapse (desktop) and peek (tablet) -----------------------------------------------
  applyMode(currentMode());
  const setMode = (mode: SidebarMode) => {
    applyMode(mode);
    write(local, SIDEBAR_KEY, mode);
  };
  for (const button of document.querySelectorAll("[data-sb-collapse]"))
    button.addEventListener("click", () => setMode(otherSidebarMode(currentMode())), options);
  root.querySelector(".sb-brand")?.addEventListener(
    "click",
    (event) => {
      if (!railActsAsExpand()) return;
      event.preventDefault();
      setMode("expanded");
    },
    options,
  );
  window.matchMedia(DESKTOP).addEventListener("change", () => syncBrand(currentMode()), options);

  // ---- Phone drawer ------------------------------------------------------------------------
  const supportsPopover = typeof root.showPopover === "function";
  const openers = [...document.querySelectorAll<HTMLElement>("[data-sb-open]")];
  const isOpen = () =>
    supportsPopover ? root.matches(":popover-open") : root.hasAttribute("data-open");
  const syncOpeners = () => {
    for (const opener of openers) opener.setAttribute("aria-expanded", String(isOpen()));
  };
  const setDrawerModality = (open: boolean) => {
    if (open) {
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
    } else {
      root.removeAttribute("role");
      root.removeAttribute("aria-modal");
    }
    for (const selector of ["#main-content", "[data-app-bottom-nav]", "footer"]) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el) el.inert = open;
    }
  };
  const openDrawer = () => {
    if (isOpen()) return;
    if (supportsPopover) {
      root.showPopover();
    } else {
      root.setAttribute("data-open", "");
      setDrawerModality(true);
      syncOpeners();
      root.querySelector<HTMLElement>("[data-sb-close]")?.focus({ preventScroll: true });
    }
  };
  const closeDrawer = (restoreFocus = true) => {
    if (!isOpen()) return;
    if (supportsPopover) {
      root.hidePopover();
    } else {
      root.removeAttribute("data-open");
      setDrawerModality(false);
      syncOpeners();
    }
    if (restoreFocus) openers[0]?.focus();
  };
  if (supportsPopover) {
    root.addEventListener(
      "toggle",
      (event) => {
        const open = (event as ToggleEvent).newState === "open";
        setDrawerModality(open);
        syncOpeners();
        if (open)
          root.querySelector<HTMLElement>("[data-sb-close]")?.focus({ preventScroll: true });
      },
      options,
    );
  } else {
    // Without the Popover API the buttons toggle a class instead.
    for (const opener of openers)
      opener.addEventListener("click", () => (isOpen() ? closeDrawer() : openDrawer()), options);
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && isOpen()) closeDrawer();
      },
      options,
    );
  }
  root.querySelector("[data-sb-close]")?.addEventListener("click", () => closeDrawer(), options);
  // Following a link or running a tool dismisses the drawer first, so dialogs open on a clean page.
  root.addEventListener(
    "click",
    (event) => {
      const target =
        event.target instanceof Element ? event.target.closest("a, [data-sb-action]") : null;
      if (target && isOpen()) closeDrawer(false);
    },
    options,
  );
  const railQuery = window.matchMedia(TABLET);
  railQuery.addEventListener(
    "change",
    () => {
      if (railQuery.matches) closeDrawer(false);
      root.removeAttribute("data-peek");
    },
    options,
  );

  // ---- Toggle shortcut and palette action --------------------------------------------------
  const peek = (on: boolean) => {
    if (on) {
      root.setAttribute("data-peek", "");
      root.querySelector<HTMLElement>("[data-sb-link]")?.focus({ preventScroll: true });
    } else {
      root.removeAttribute("data-peek");
    }
  };
  const toggle = () => {
    if (window.matchMedia(DESKTOP).matches) setMode(otherSidebarMode(currentMode()));
    else if (window.matchMedia(TABLET).matches) peek(!root.hasAttribute("data-peek"));
    else if (isOpen()) closeDrawer();
    else openDrawer();
  };
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key.toLowerCase() === "b" && (event.ctrlKey || event.metaKey)) {
        if (event.altKey || event.shiftKey || event.defaultPrevented) return;
        if (isTypingTarget(document.activeElement)) return;
        event.preventDefault();
        toggle();
        return;
      }
      if (event.key === "Escape" && root.hasAttribute("data-peek")) peek(false);
    },
    options,
  );
  document.addEventListener(SIDEBAR_TOGGLE_EVENT, toggle, options);
  document.addEventListener(
    "click",
    (event) => {
      if (
        root.hasAttribute("data-peek") &&
        event.target instanceof Node &&
        !root.contains(event.target)
      )
        peek(false);
    },
    options,
  );

  // ---- Changelog "New" badge ---------------------------------------------------------------
  const changelog = root.querySelector<HTMLElement>("[data-open-changelog]");
  const renderChangelog = () => {
    const badge = root.querySelector<HTMLElement>("[data-sb-changelog-new]");
    if (!badge) return;
    badge.hidden = !hasUnreadChangelog(
      read(local, CHANGELOG_READ_KEY),
      changelog?.dataset["version"] ?? "",
    );
  };
  // Opening the changelog records the version as read; re-check once that has happened.
  changelog?.addEventListener("click", () => setTimeout(renderChangelog, 0), options);
  window.addEventListener("storage", renderChangelog, options);
  window.addEventListener("pageshow", renderChangelog, options);
  renderChangelog();
}
