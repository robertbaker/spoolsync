/** LocalStorage key holding the desktop sidebar's state. Registered in `saved-data.ts`. */
export const SIDEBAR_KEY = "spoolsync:sidebar";

/** Fired on `document` to toggle the sidebar (collapse on desktop, open the drawer on phones). */
export const SIDEBAR_TOGGLE_EVENT = "spoolsync:toggle-sidebar";

export type SidebarMode = "expanded" | "collapsed";

/** Reads a stored mode; anything unexpected falls back to the expanded default. */
export function parseSidebarMode(raw: string | null | undefined): SidebarMode {
  return raw === "collapsed" ? "collapsed" : "expanded";
}

export function otherSidebarMode(mode: SidebarMode): SidebarMode {
  return mode === "expanded" ? "collapsed" : "expanded";
}

/** Paths compare without a trailing slash or the `.html` a file-format static build reports. */
const trimPath = (path: string) =>
  path.replace(/(?:\/index)?\.html$/, "").replace(/\/+$/, "") || "/";

export interface NavTarget {
  href: string;
  matchPaths?: readonly string[] | undefined;
}

/**
 * Whether a navigation entry is the current page. An entry is current on its own path, on any of
 * its `matchPaths`, and (except the home page) on pages beneath it, so a blog post keeps
 * "Resources" current.
 */
export function isNavCurrent(link: NavTarget, pathname: string): boolean {
  const path = trimPath(pathname);
  return [link.href, ...(link.matchPaths ?? [])].some((candidate) => {
    const target = trimPath(candidate.split("#")[0] ?? candidate);
    return target === path || (target !== "/" && path.startsWith(`${target}/`));
  });
}

/**
 * Whether the changelog has news the visitor has not opened: they have opened it before and the
 * running version is newer than the one they last read. A first-ever visit shows nothing.
 */
export function hasUnreadChangelog(readVersion: string | null, current: string): boolean {
  return Boolean(current) && readVersion !== null && readVersion !== current;
}
