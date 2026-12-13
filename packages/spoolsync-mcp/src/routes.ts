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

/** Build a loopback URL for a Svelte app hash route and optional query parameters. */
export function buildAppUrl(
  port: number,
  route: AppRoute,
  query?: Readonly<Record<string, string>>,
): string {
  const params = new URLSearchParams(query);
  const search = params.toString();
  return `http://127.0.0.1:${port}/#/${route}${search ? `?${search}` : ""}`;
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
