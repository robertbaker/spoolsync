import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
import { CHANGELOG_URL } from "@spoolsync/web-shared/features/changelog/changelog";

const CACHE_KEY = "spoolsync:changelog-cache";
const FETCH_TIMEOUT_MS = 8000;

export interface CachedChangelog {
  text: string;
  fetchedAt: string;
}

export function readCache(): CachedChangelog | null {
  try {
    const parsed = JSON.parse(read(local, CACHE_KEY) ?? "null") as Partial<CachedChangelog> | null;
    return parsed && typeof parsed.text === "string" && typeof parsed.fetchedAt === "string"
      ? { text: parsed.text, fetchedAt: parsed.fetchedAt }
      : null;
  } catch {
    return null;
  }
}

/** Fetches the changelog from GitHub, giving up after a few seconds so the dialog never hangs. */
export async function fetchChangelog(): Promise<string> {
  const response = await fetch(CHANGELOG_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
  const text = await response.text();
  write(local, CACHE_KEY, JSON.stringify({ text, fetchedAt: new Date().toISOString() }));
  return text;
}
