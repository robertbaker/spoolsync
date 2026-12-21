import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { SPOOLSYNC_ASSISTANT_SETTINGS } from "@spoolsync/core/assistant";
import type { LoadResult } from "@spoolsync/core/core/model";
import {
  parseOrganizeState,
  serializeOrganizeState,
  type OrganizeState,
} from "@spoolsync/core/workflow";
import { CURRENCIES } from "@spoolsync/web-shared/features/units/units";
import { LOCALES } from "@spoolsync/web-shared/i18n";

import { runSpoolSyncAssistantTool, type AssistantRuntimeContext } from "./tools-runtime";

const SAMPLE_INV: LoadResult = {
  source: "spoolman",
  loadedAt: "2026-01-01T00:00:00.000Z",
  spools: [
    {
      source: "spoolman",
      sourceId: "1",
      name: "Matte Black PLA",
      vendor: "Bambu Lab",
      material: "PLA",
      colors: ["111111"],
      diameter: 1.75,
      density: 1.24,
      nozzleTempMin: 190,
      nozzleTempMax: 220,
      bedTempMin: 50,
      bedTempMax: 60,
      remainingWeight: 150,
      initialWeight: 1000,
      emptySpoolWeight: 250,
      location: "Shelf A",
      price: 20,
      purchasedOn: null,
      lotNr: null,
      upc: null,
      finish: null,
      td: null,
      comment: "",
      archived: false,
      crossIds: {},
      raw: {},
    },
    {
      source: "spoolman",
      sourceId: "2",
      name: "Signal White PETG",
      vendor: "Prusament",
      material: "PETG",
      colors: ["ffffff"],
      diameter: 1.75,
      density: 1.27,
      nozzleTempMin: 230,
      nozzleTempMax: 250,
      bedTempMin: 70,
      bedTempMax: 85,
      remainingWeight: 800,
      initialWeight: 1000,
      emptySpoolWeight: 200,
      location: "Drybox 1",
      price: 29,
      purchasedOn: null,
      lotNr: null,
      upc: null,
      finish: null,
      td: null,
      comment: "",
      archived: false,
      crossIds: {},
      raw: {},
    },
  ],
  warnings: [],
};

function makeContext(overrides: Partial<AssistantRuntimeContext> = {}): AssistantRuntimeContext {
  return {
    route: "inventory",
    session: null,
    inventories: [SAMPLE_INV],
    stagedFixCount: 0,
    stageHealthCorrection: () => true,
    onSyncChanged: () => {},
    onSettingsChanged: () => {},
    navigate: () => {},
    openOverlay: () => {},
    ...overrides,
  };
}

describe("assistant-tools-runtime", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("reports status, filters spools, and computes stats", async () => {
    const ctx = makeContext();
    const status = await runSpoolSyncAssistantTool(
      { id: "1", name: "get_status", arguments: {} },
      ctx,
    );
    expect(status.ok).toBe(true);
    expect((status.content as { totalSpools: number }).totalSpools).toBe(2);

    const list = await runSpoolSyncAssistantTool(
      { id: "2", name: "list_spools", arguments: { material: "PLA" } },
      ctx,
    );
    expect((list.content as { totalMatched: number }).totalMatched).toBe(1);

    const stats = await runSpoolSyncAssistantTool(
      { id: "3", name: "inventory_stats", arguments: { groupBy: "material" } },
      ctx,
    );
    expect((stats.content as { totalRemainingG: number }).totalRemainingG).toBe(950);
  });

  it("applies saved low-stock overrides, as the app's screens do", async () => {
    // PETG at 80% only counts as low under this material override.
    localStorage.setItem("spoolsync:low-stock-rules", JSON.stringify({ materials: { petg: 90 } }));
    const ctx = makeContext();
    const reorder = await runSpoolSyncAssistantTool(
      { id: "r", name: "reorder_list", arguments: {} },
      ctx,
    );
    const items = (reorder.content as { items: Array<{ spoolKey: string }> }).items;
    expect(items.map((item) => item.spoolKey)).toEqual(["spoolman:1", "spoolman:2"]);
    const low = await runSpoolSyncAssistantTool(
      { id: "l", name: "list_spools", arguments: { lowStockOnly: true } },
      ctx,
    );
    expect((low.content as { totalMatched: number }).totalMatched).toBe(2);
  });

  it("fails a health report for an unknown issue id instead of listing everything", async () => {
    const result = await runSpoolSyncAssistantTool(
      { id: "h", name: "health_report", arguments: { issue: "no-such-issue" } },
      makeContext(),
    );
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Unknown issue");
  });

  it("navigates the app and stages health fixes", async () => {
    let navigated = "";
    let stagedIssue = "";
    const ctx = makeContext({
      navigate: (hash) => {
        navigated = hash;
      },
      stageHealthCorrection: (correction) => {
        stagedIssue = correction.issue;
        return true;
      },
    });

    const nav = await runSpoolSyncAssistantTool(
      { id: "4", name: "navigate_app", arguments: { route: "insights" } },
      ctx,
    );
    expect(nav.ok).toBe(true);
    expect(navigated).toBe("#/insights");

    const fix = await runSpoolSyncAssistantTool(
      {
        id: "5",
        name: "stage_health_fix",
        arguments: { spoolKey: "spoolman:1", field: "location", value: "Shelf B" },
      },
      ctx,
    );
    expect(fix.ok).toBe(true);
    expect(stagedIssue).toBe("missing-location");

    const emptyLocationFix = await runSpoolSyncAssistantTool(
      {
        id: "6",
        name: "stage_health_fix",
        arguments: { spoolKey: "spoolman:1", field: "location", value: "   " },
      },
      ctx,
    );
    expect(emptyLocationFix.ok).toBe(false);
    expect(emptyLocationFix.error).toContain("non-empty");
  });

  it("reads organize summary, filters organize spools, and suggests spots without mutating state", async () => {
    const ctx = makeContext();

    const defaultSummary = await runSpoolSyncAssistantTool(
      { id: "7", name: "get_organize_summary", arguments: {} },
      ctx,
    );
    expect(defaultSummary.ok).toBe(true);
    expect(defaultSummary.content).toMatchObject({
      hasSavedState: false,
      total: 2,
      placed: 0,
      pending: 2,
      unplaced: 0,
      moves: 0,
    });

    const savedState: OrganizeState = {
      version: 1,
      plan: {
        "spoolman:1": "Main Rack - Shelf 1, Slot 2",
      },
      decisions: {
        "spoolman:2": {
          status: "placed",
          location: "Drybox 1",
          at: "2026-01-01T00:00:00.000Z",
        },
      },
      layout: {
        "Main Rack": { "Shelf 1": 4 },
      },
      types: [],
      unitTypes: {
        "Main Rack": "4-slot shelf",
      },
      lockedSlots: ["Main Rack - Shelf 1, Slot 1"],
      dryMaterials: [],
      unitOrder: [],
    };
    const serialized = serializeOrganizeState(savedState);
    localStorage.setItem("spoolsync:organize", serialized);

    const summary = await runSpoolSyncAssistantTool(
      { id: "8", name: "get_organize_summary", arguments: {} },
      ctx,
    );
    expect(summary.ok).toBe(true);
    expect(summary.content).toMatchObject({
      hasSavedState: true,
      total: 2,
      placed: 1,
      pending: 1,
      moves: 1,
    });

    const moves = await runSpoolSyncAssistantTool(
      { id: "9", name: "list_organize_spools", arguments: { status: "moves" } },
      ctx,
    );
    expect(moves.ok).toBe(true);
    expect(moves.content).toMatchObject({
      statusFilter: "moves",
      totalMatched: 1,
      spools: [
        {
          key: "spoolman:1",
          currentLocation: "Shelf A",
          targetLocation: "Main Rack - Shelf 1, Slot 2",
          status: "pending",
          isMove: true,
        },
      ],
    });

    const queried = await runSpoolSyncAssistantTool(
      { id: "10", name: "list_organize_spools", arguments: { query: "PETG", status: "placed" } },
      ctx,
    );
    expect(queried.ok).toBe(true);
    expect((queried.content as { totalMatched: number }).totalMatched).toBe(1);

    const openSpots = await runSpoolSyncAssistantTool(
      { id: "11", name: "suggest_organize_spot", arguments: { limit: 5 } },
      ctx,
    );
    expect(openSpots.ok).toBe(true);
    const openSlots = (openSpots.content as { openSlots: Array<{ location: string }> }).openSlots;
    expect(openSlots.some((slot) => slot.location === "Main Rack - Shelf 1, Slot 3")).toBe(true);
    expect(openSlots.some((slot) => slot.location === "Main Rack - Shelf 1, Slot 1")).toBe(false);

    const suggested = await runSpoolSyncAssistantTool(
      { id: "12", name: "suggest_organize_spot", arguments: { spoolKey: "spoolman:1" } },
      ctx,
    );
    expect(suggested.ok).toBe(true);
    expect(
      (suggested.content as { suggestedLocation: string | null }).suggestedLocation,
    ).toBeTruthy();
    expect(localStorage.getItem("spoolsync:organize")).toBe(serialized);

    const missing = await runSpoolSyncAssistantTool(
      { id: "13", name: "suggest_organize_spot", arguments: { spoolKey: "spoolman:999" } },
      ctx,
    );
    expect(missing.ok).toBe(false);
  });

  it("moves, decides, and arranges organize spools while persisting spoolsync:organize", async () => {
    const ctx = makeContext();
    const initialState: OrganizeState = {
      version: 1,
      plan: {},
      decisions: {},
      layout: {
        "Main Rack": { "Shelf 1": 2 },
      },
      types: [],
      unitTypes: {
        "Main Rack": "2-slot shelf",
      },
      lockedSlots: [],
      dryMaterials: [],
      unitOrder: [],
    };
    localStorage.setItem("spoolsync:organize", serializeOrganizeState(initialState));

    const moved = await runSpoolSyncAssistantTool(
      {
        id: "14",
        name: "move_organize_spool",
        arguments: { spoolKey: "spoolman:1", location: "Main Rack - Shelf 1, Slot 2" },
      },
      ctx,
    );
    expect(moved.ok).toBe(true);
    expect(moved.content).toMatchObject({
      spoolKey: "spoolman:1",
      targetLocation: "Main Rack - Shelf 1, Slot 2",
      saved: true,
    });
    const afterMove = parseOrganizeState(localStorage.getItem("spoolsync:organize") ?? "");
    expect(afterMove.plan["spoolman:1"]).toBe("Main Rack - Shelf 1, Slot 2");

    const decided = await runSpoolSyncAssistantTool(
      {
        id: "15",
        name: "decide_organize_spool",
        arguments: { spoolKey: "spoolman:1", status: "placed" },
      },
      ctx,
    );
    expect(decided.ok).toBe(true);
    expect(decided.content).toMatchObject({
      spoolKey: "spoolman:1",
      status: "placed",
      targetLocation: "Main Rack - Shelf 1, Slot 2",
      saved: true,
    });
    const afterDecide = parseOrganizeState(localStorage.getItem("spoolsync:organize") ?? "");
    expect(afterDecide.decisions["spoolman:1"]).toMatchObject({
      status: "placed",
      location: "Main Rack - Shelf 1, Slot 2",
    });

    const arranged = await runSpoolSyncAssistantTool(
      {
        id: "16",
        name: "arrange_organize_spools",
        arguments: { strategy: "weight-asc", keepPlaced: true, skipEmpty: true },
      },
      ctx,
    );
    expect(arranged.ok).toBe(true);
    expect(arranged.content).toMatchObject({
      strategy: "weight-asc",
      keepPlaced: true,
      skipEmpty: true,
      unplaced: 0,
      placed: 1,
      total: 2,
      saved: true,
    });
    const afterArrange = parseOrganizeState(localStorage.getItem("spoolsync:organize") ?? "");
    expect(afterArrange.plan["spoolman:1"]).toBe("Main Rack - Shelf 1, Slot 2");
    expect(afterArrange.plan["spoolman:2"]).toBe("Main Rack - Shelf 1, Slot 1");

    const badStatus = await runSpoolSyncAssistantTool(
      {
        id: "17",
        name: "decide_organize_spool",
        arguments: { spoolKey: "spoolman:1", status: "pending" },
      },
      ctx,
    );
    expect(badStatus.ok).toBe(false);

    const badStrategy = await runSpoolSyncAssistantTool(
      {
        id: "18",
        name: "arrange_organize_spools",
        arguments: { strategy: "random" },
      },
      ctx,
    );
    expect(badStrategy.ok).toBe(false);

    const unknownSpool = await runSpoolSyncAssistantTool(
      {
        id: "19",
        name: "move_organize_spool",
        arguments: { spoolKey: "spoolman:999", location: "Shelf Z" },
      },
      ctx,
    );
    expect(unknownSpool.ok).toBe(false);
  });
});

it("the assistant offers every currency and language the app does", () => {
  const options = (id: string) =>
    SPOOLSYNC_ASSISTANT_SETTINGS.find((spec) => spec.id === id)?.options;
  expect(options("display.currency")).toEqual(CURRENCIES.map((code) => code || "none"));
  expect(options("display.language")).toEqual([...LOCALES]);
});

it("clearing inventories through the assistant also clears their drafts", async () => {
  sessionStorage.clear();
  sessionStorage.setItem("spoolsync:load:spoolman", "{}");
  for (const key of [
    "spoolsync:health-draft",
    "spoolsync:health-editor:health",
    "spoolsync:apply-selections",
    "spoolsync:sync-history-draft",
  ])
    sessionStorage.setItem(key, "{}");
  const result = await runSpoolSyncAssistantTool(
    { id: "c1", name: "clear_inventories", arguments: {} },
    makeContext(),
  );
  expect(result.ok).toBe(true);
  expect(sessionStorage.length).toBe(0);
});
