import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
import {
  CHANGELOG_URL,
  findRelease,
  isOlderThanLatest,
  parseChangelog,
  releasesSince,
  type ChangelogRelease,
} from "@spoolsync/web-shared/features/changelog/changelog";

import cliPackage from "../../../../../packages/spoolsync-cli/package.json";
import { tr } from "../../i18n";

/** The running SpoolSync version; releases are cut from the CLI package. */
export const APP_VERSION: string = cliPackage.version;

/** Shared with the website's changelog dialog so the offline copy and "new since" carry over. */
export const CHANGELOG_CACHE_KEY = "spoolsync:changelog-cache";
export const CHANGELOG_SEEN_KEY = "spoolsync:last-seen-version";
export const CHANGELOG_READ_KEY = "spoolsync:changelog-read";
/** Releases shown in Settings; older ones are one link away on GitHub. */
export const CHANGELOG_MAX_RELEASES = 20;
const FETCH_TIMEOUT_MS = 8000;

export interface CachedChangelog {
  text: string;
  fetchedAt: string;
}

export interface ChangelogStore {
  read(key: string): string | null;
  write(key: string, value: string | null): void;
}

export const browserChangelogStore: ChangelogStore = {
  read: (key) => read(local, key),
  write: (key, value) => void write(local, key, value),
};

export function readChangelogCache(
  store: ChangelogStore = browserChangelogStore,
): CachedChangelog | null {
  try {
    const parsed = JSON.parse(
      store.read(CHANGELOG_CACHE_KEY) ?? "null",
    ) as Partial<CachedChangelog> | null;
    return parsed && typeof parsed.text === "string" && typeof parsed.fetchedAt === "string"
      ? { text: parsed.text, fetchedAt: parsed.fetchedAt }
      : null;
  } catch {
    return null;
  }
}

export type ChangelogFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Fetches the changelog from GitHub and keeps a copy for offline use. Gives up after a few seconds. */
export async function fetchChangelogText(
  fetcher: ChangelogFetch = (url, init) => fetch(url, init),
  store: ChangelogStore = browserChangelogStore,
  now: () => Date = () => new Date(),
): Promise<string> {
  const response = await fetcher(CHANGELOG_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
  const text = await response.text();
  store.write(CHANGELOG_CACHE_KEY, JSON.stringify({ text, fetchedAt: now().toISOString() }));
  return text;
}

/** A plain reason for a failed fetch; timeouts and aborts read as "too long". */
export function describeChangelogFailure(error: unknown): string {
  return error instanceof Error && error.name !== "AbortError" && error.name !== "TimeoutError"
    ? error.message
    : tr("app.log.timeout");
}

export interface ChangelogView {
  releases: ChangelogRelease[];
  /** Whether more releases exist than are shown. */
  truncated: boolean;
  /** Versions published after the one the changelog was last opened at. */
  newVersions: Set<string>;
  /** Where the running version stands against the file. */
  note: string | null;
}

/** Turns changelog Markdown into what the Settings panel shows. */
export function changelogView(text: string, current: string, seen: string | null): ChangelogView {
  const all = parseChangelog(text);
  const note = !all.length
    ? tr("app.log.empty")
    : !findRelease(all, current)
      ? `Version ${current} is not in the changelog yet, so it includes changes that have not been released.`
      : isOlderThanLatest(all, current)
        ? `A newer version, ${all[0]!.version}, is available. Reload the page to get it.`
        : null;
  return {
    releases: all.slice(0, CHANGELOG_MAX_RELEASES),
    truncated: all.length > CHANGELOG_MAX_RELEASES,
    newVersions: new Set(releasesSince(all, seen).map((release) => release.version)),
    note,
  };
}

/**
 * Records that the changelog was opened at `current` and returns the version it was last opened at
 * before, which is the baseline for "new since you last looked".
 */
export function markChangelogRead(
  current: string,
  store: ChangelogStore = browserChangelogStore,
): string | null {
  const seen = store.read(CHANGELOG_READ_KEY) ?? store.read(CHANGELOG_SEEN_KEY);
  store.write(CHANGELOG_SEEN_KEY, current);
  store.write(CHANGELOG_READ_KEY, current);
  return seen;
}

/**
 * The version to announce, once, on the first load after it changed. A first-ever visit only
 * records the version, so nobody is told about an update they never had.
 */
export function takeUpdateNotice(
  current: string,
  store: ChangelogStore = browserChangelogStore,
): string | null {
  const seen = store.read(CHANGELOG_SEEN_KEY);
  if (!current || seen === current) return null;
  store.write(CHANGELOG_SEEN_KEY, current);
  if (!seen) return null;
  // The version they had before is the baseline for "new since you last looked".
  if (store.read(CHANGELOG_READ_KEY) === null) store.write(CHANGELOG_READ_KEY, seen);
  return current;
}
