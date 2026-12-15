import { beforeEach, expect, test } from "bun:test";

import type { CommonSpool } from "@spoolsync/core/core/model";

import {
  formatFileSize,
  loadPreview,
  markSourceUsed,
  matchesSourceFilter,
  orderByRecent,
  readRecentSources,
  RECENT_SOURCES_KEY,
  shouldAutoFetch,
} from "./load-sources";

beforeEach(() => localStorage.clear());

test("recent services keep the four newest, deduplicated, and ignore unknown values", () => {
  localStorage.setItem(RECENT_SOURCES_KEY, JSON.stringify(["nope", "spoolio", 3]));
  expect(readRecentSources()).toEqual(["spoolio"]);
  for (const source of [
    "spoolman",
    "spoolio",
    "tigertag",
    "bambuddy",
    "filamentdb",
    "spoolman",
  ] as const)
    markSourceUsed(source);
  expect(readRecentSources()).toEqual(["spoolman", "filamentdb", "bambuddy", "tigertag"]);
  localStorage.setItem(RECENT_SOURCES_KEY, "{broken");
  expect(readRecentSources()).toEqual([]);
});

test("recent services move to the front without reordering the rest", () => {
  const items = ["spoolman", "spoolio", "tigertag", "bambuddy"] as const;
  expect(orderByRecent(items, ["bambuddy", "spoolio"], (id) => id)).toEqual([
    "bambuddy",
    "spoolio",
    "spoolman",
    "tigertag",
  ]);
  expect(orderByRecent(items, [], (id) => id)).toEqual([...items]);
});

test("service filters combine search text with the chosen chip", () => {
  const service = {
    id: "spoolman" as const,
    searchText: "spoolman api json csv",
    apiInBrowser: true,
    canWrite: true,
  };
  const readonly = {
    id: "spoolio" as const,
    searchText: "spoolio json",
    apiInBrowser: false,
    canWrite: false,
  };
  const loaded = new Set(["spoolio" as const]);
  expect(matchesSourceFilter(service, "all", " CSV ", loaded)).toBe(true);
  expect(matchesSourceFilter(readonly, "all", "csv", loaded)).toBe(false);
  expect(matchesSourceFilter(service, "api", "", loaded)).toBe(true);
  expect(matchesSourceFilter(readonly, "api", "", loaded)).toBe(false);
  expect(matchesSourceFilter(readonly, "readonly", "", loaded)).toBe(true);
  expect(matchesSourceFilter(service, "loaded", "", loaded)).toBe(false);
  expect(matchesSourceFilter(readonly, "loaded", "", loaded)).toBe(true);
});

test("file sizes and previews are short and safe to show", () => {
  expect(formatFileSize(900)).toBe("900 B");
  expect(formatFileSize(4096)).toBe("4 KB");
  expect(formatFileSize(3 * 1024 * 1024)).toBe("3.0 MB");

  const spool = (index: number, color: string, remaining: number | null) =>
    ({
      sourceId: `s${index}`,
      vendor: index === 0 ? "" : "Example",
      material: index === 0 ? "" : "PLA",
      name: index === 0 ? "" : `Red ${index}`,
      colors: [color],
      remainingWeight: remaining,
    }) as unknown as CommonSpool;
  const preview = loadPreview({
    spools: [
      spool(0, "ff0000", 812.4),
      ...Array.from({ length: 6 }, (_, index) => spool(index + 1, "url(x)", null)),
    ],
    warnings: ["a", "b", "c", "d"],
  });
  expect(preview.spools).toHaveLength(5);
  expect(preview.spools[0]).toMatchObject({
    label: "s0",
    color: "#ff0000",
    remaining: "812 g left",
  });
  expect(preview.spools[1]).toMatchObject({
    label: "Example PLA Red 1",
    color: null,
    remaining: "",
  });
  expect(preview.more).toBe(2);
  expect(preview.notes).toEqual(["a", "b", "c"]);
  expect(preview.noteCount).toBe(4);
});

test("auto-fetch skips services already loaded when the screen opened", () => {
  const loaded = new Set(["spoolman" as const]);
  expect(shouldAutoFetch("spoolman", true, loaded)).toBe(false);
  expect(shouldAutoFetch("tigertag", true, loaded)).toBe(true);
  expect(shouldAutoFetch("tigertag", false, loaded)).toBe(false);
});
