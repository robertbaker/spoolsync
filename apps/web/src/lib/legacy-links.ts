export function isLocalApp(): boolean {
  return location.hostname === "127.0.0.1" || location.hostname === "localhost";
}

export function legacyLoadUrl(anchor = ""): string {
  const prefix = isLocalApp()
    ? location.port === "5173"
      ? "http://localhost:4321/load"
      : "https://www.spoolsync.com/load"
    : "/load";
  return `${prefix}${anchor}`;
}
