import { expect, test } from "bun:test";

import type { LoadResult } from "@spoolsync/core/core/model";
import { resultsFor } from "@spoolsync/web-shared/features/command-palette/rank";

import { paletteCommands, paletteSpools, spoolHash, type PaletteContext } from "./commands";

function context(overrides: Partial<PaletteContext> = {}) {
  const visited: string[] = [];
  const opened: string[] = [];
  const value: PaletteContext = {
    destinations: [
      { id: "inventory", label: "Inventory" },
      { id: "review", label: "Sync" },
      { id: "tools", label: "Health" },
    ],
    current: "inventory",
    loadedCount: 0,
    installAvailable: false,
    updateWaiting: false,
    navigate: (hash) => visited.push(hash),
    reveal: (route, target) => visited.push(`${route}#${target}`),
    showShortcuts: () => {},
    weightUnit: "g",
    toggleUnits: () => {},
    downloadCombined: () => {},
    startTour: () => {},
    openSetup: () => {},
    install: () => {},
    update: () => {},
    openLink: (url) => opened.push(url),
    ...overrides,
  };
  return { value, visited, opened };
}

test("screens navigate with hash routes and mark the current one", () => {
  const { value, visited } = context();
  const items = paletteCommands(value);
  const sync = items.find((item) => item.id === "page:review")!;
  sync.run();
  expect(visited).toEqual(["#/review"]);
  expect(items.find((item) => item.id === "page:inventory")!.subtitle).toBe("You are here");
  expect(items.some((item) => item.id === "page:load")).toBe(true);
  expect(items.some((item) => item.id === "page:apply")).toBe(false);
});

test("apply, install, and update appear only when they can run", () => {
  const ids = paletteCommands(
    context({ loadedCount: 1, installAvailable: true, updateWaiting: true }).value,
  ).map((item) => item.id);
  expect(ids).toContain("page:apply");
  expect(ids).toContain("action:install");
  expect(ids).toContain("action:update");
});

test("typing a screen name ranks that screen first", () => {
  const items = paletteCommands(context().value);
  expect(resultsFor("health", items, [], [])[0]!.id).toBe("page:tools");
  expect(resultsFor("shortcuts", items, [], [])[0]!.id).toBe("action:shortcuts");
});

test("website links open the public site", () => {
  const { value, opened } = context();
  paletteCommands(value)
    .find((item) => item.id === "action:website")!
    .run();
  expect(opened).toEqual(["https://www.spoolsync.com/"]);
});

test("a spool opens on Sync by its key", () => {
  const visited: string[] = [];
  const inventory = {
    source: "spoolman",
    spools: [
      {
        source: "spoolman",
        sourceId: "7",
        vendor: "Example",
        material: "PLA",
        name: "Blue",
        remainingWeight: 500,
      },
    ],
  } as unknown as LoadResult;
  const [spool] = paletteSpools([inventory], (hash) => visited.push(hash));
  expect(spool!.title).toBe("Example PLA Blue");
  spool!.run();
  expect(visited).toEqual([spoolHash("spoolman:7")]);
  expect(spoolHash("spoolman:7")).toBe("#/review?spool=spoolman%3A7");
});

test("export and weigh-in commands need a loaded inventory, the unit switch does not", () => {
  const ids = (loadedCount: number) =>
    paletteCommands(context({ loadedCount }).value).map((item) => item.id);
  expect(ids(0)).toContain("action:units");
  expect(ids(0)).not.toContain("action:weigh-in");
  expect(ids(1)).toEqual(expect.arrayContaining(["action:download-combined", "action:weigh-in"]));
});
