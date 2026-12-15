import { expect, test } from "bun:test";

import {
  CHANGELOG_CACHE_KEY,
  CHANGELOG_READ_KEY,
  CHANGELOG_SEEN_KEY,
  changelogView,
  describeChangelogFailure,
  fetchChangelogText,
  markChangelogRead,
  readChangelogCache,
  takeUpdateNotice,
  type ChangelogStore,
} from "./settings-changelog";

function memoryStore(
  initial: Record<string, string> = {},
): ChangelogStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    read: (key) => data.get(key) ?? null,
    write: (key, value) => {
      if (value === null) data.delete(key);
      else data.set(key, value);
    },
  };
}

const MARKDOWN = `# Changelog

## [0.3.0](https://github.com/example/compare/v0.2.0...v0.3.0) (2026-11-02)

### Features

* **web:** add a theme picker ([abc1234](https://github.com/example/commit/abc1234))

## [0.2.0](https://github.com/example/compare/v0.1.0...v0.2.0) (2026-10-01)

### Bug Fixes

* fix a thing
`;

test("fetch keeps a dated copy for offline use", async () => {
  const store = memoryStore();
  const text = await fetchChangelogText(
    async () => new Response(MARKDOWN),
    store,
    () => new Date("2026-12-01T00:00:00Z"),
  );
  expect(text).toBe(MARKDOWN);
  expect(readChangelogCache(store)).toEqual({
    text: MARKDOWN,
    fetchedAt: "2026-12-01T00:00:00.000Z",
  });
});

test("a failed fetch keeps the earlier copy and explains itself", async () => {
  const store = memoryStore({
    [CHANGELOG_CACHE_KEY]: JSON.stringify({
      text: "old",
      fetchedAt: "2026-01-01",
    }),
  });
  const failure = await fetchChangelogText(
    async () => new Response("", { status: 503 }),
    store,
  ).catch((error: unknown) => error);
  expect(describeChangelogFailure(failure)).toBe("GitHub answered 503.");
  expect(readChangelogCache(store)?.text).toBe("old");
  const timeout = new DOMException("timed out", "TimeoutError");
  expect(describeChangelogFailure(timeout)).toBe("It took too long to answer.");
});

test("a damaged cache is ignored", () => {
  expect(readChangelogCache(memoryStore({ [CHANGELOG_CACHE_KEY]: "{" }))).toBeNull();
  expect(readChangelogCache(memoryStore({ [CHANGELOG_CACHE_KEY]: '{"text":1}' }))).toBeNull();
});

test("view marks releases new since the last read and notes the running version", () => {
  const view = changelogView(MARKDOWN, "0.2.0", "0.2.0");
  expect(view.releases.map((release) => release.version)).toEqual(["0.3.0", "0.2.0"]);
  expect([...view.newVersions]).toEqual(["0.3.0"]);
  expect(view.note).toContain("newer version, 0.3.0");
  expect(changelogView(MARKDOWN, "0.3.0", null).note).toBeNull();
  expect(changelogView(MARKDOWN, "0.4.0", null).note).toContain("not in the changelog yet");
  expect(changelogView("", "0.4.0", null).note).toBe("The changelog lists no releases yet.");
});

test("marking read returns the earlier baseline and records the running version", () => {
  const store = memoryStore({ [CHANGELOG_READ_KEY]: "0.1.0" });
  expect(markChangelogRead("0.3.0", store)).toBe("0.1.0");
  expect(store.data.get(CHANGELOG_READ_KEY)).toBe("0.3.0");
  expect(store.data.get(CHANGELOG_SEEN_KEY)).toBe("0.3.0");
  expect(markChangelogRead("0.3.0", memoryStore())).toBeNull();
});

test("an update is announced once, and never on a first visit", () => {
  const store = memoryStore();
  expect(takeUpdateNotice("1.0.0", store)).toBeNull();
  expect(takeUpdateNotice("1.1.0", store)).toBe("1.1.0");
  expect(takeUpdateNotice("1.1.0", store)).toBeNull();
  expect(store.data.get(CHANGELOG_READ_KEY)).toBe("1.0.0");
});
