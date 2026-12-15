export const APP_ROUTES = [
  "inventory",
  "insights",
  "load",
  "review",
  "apply",
  "tools",
  "workshop",
  "organize",
  "share",
  "settings",
] as const;

export type AppRoute = (typeof APP_ROUTES)[number];

/** The hosted app every MCP browser session talks to; override only for development. */
export const APP_ORIGIN = (process.env.SPOOLSYNC_APP_URL ?? "https://app.spoolsync.com").replace(
  /\/+$/,
  "",
);

/** Build a URL for a Svelte app hash route and optional query parameters. */
export function buildAppUrl(route: AppRoute, query?: Readonly<Record<string, string>>): string {
  const params = new URLSearchParams(query);
  const search = params.toString();
  return `${APP_ORIGIN}/#/${route}${search ? `?${search}` : ""}`;
}

/** Extract the active Svelte app route name from a page URL. */
export function parseAppRoute(pageUrl: string): string {
  try {
    const hash = new URL(pageUrl).hash;
    if (!hash.startsWith("#/")) return "inventory";
    const route = hash.slice(2).split("?", 1)[0];
    return route || "inventory";
  } catch {
    return "inventory";
  }
}
