/**
 * The inventory pages the website used to serve, and the app screen that replaced each. The site
 * Worker redirects them so old links and bookmarks keep working.
 */
const SCREENS: Readonly<Record<string, string>> = {
  "/load": "load",
  "/sync": "review",
  "/inventory": "inventory",
  "/connections": "load",
};

/** The query parameters of the old pages that the app's screens also read, after the `#`. */
const CARRIED = ["sample", "spool"] as const;

/** The app address an old page's URL stands for, or `null` when the path was never one. */
export function legacyPageTarget(url: URL, appUrl: string): string | null {
  const path = url.pathname.replace(/(?:\.html)?\/*$/, "");
  const screen = SCREENS[path];
  if (!screen) return null;
  const query = new URLSearchParams();
  for (const name of CARRIED) {
    const value = url.searchParams.get(name);
    if (value !== null) query.set(name, value);
  }
  const suffix = query.size ? `?${query}` : "";
  return new URL(`#/${screen}${suffix}`, appUrl).href;
}
