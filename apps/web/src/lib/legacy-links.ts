export function isLocalApp(): boolean {
  return location.hostname === "127.0.0.1" || location.hostname === "localhost";
}

function legacyUrl(page: "load" | "sync", anchor: string): string {
  const prefix = isLocalApp()
    ? location.port === "5173"
      ? "http://localhost:4321"
      : "https://www.spoolsync.com"
    : "";
  return `${prefix}/${page}${anchor}`;
}

export function legacyLoadUrl(anchor = ""): string {
  return legacyUrl("load", anchor);
}

export function legacySyncUrl(anchor: string): string {
  // Astro and the Svelte app share the origin when served under /app.
  return location.pathname === "/app/" || location.pathname === "/app"
    ? `/sync${anchor}`
    : legacyUrl("sync", anchor);
}
