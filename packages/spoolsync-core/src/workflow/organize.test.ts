import { describe, expect, test } from "bun:test";

import type { CommonSpool } from "../core/model";
import {
  clearOrganizeDecision,
  decideOrganizeCard,
  emptyOrganizeState,
  findOrganizeCards,
  organizeCards,
  organizeSummary,
  parseOrganizePlan,
  parseOrganizeState,
  serializeOrganizeState,
} from "./organize";
import { arrangeOrganizeSpools } from "./organize-arrange";
import {
  addStorage,
  applyStorageTemplate,
  STORAGE_TEMPLATES,
  defaultOrganizeState,
  moveOrganizeSpool,
  organizeShelves,
  removeStorage,
  saveStorageType,
  storageTypes,
} from "./organize-shelves";

function spool(sourceId: string, over: Partial<CommonSpool> = {}): CommonSpool {
  return {
    source: "spoolman",
    sourceId,
    vendor: "Acme",
    material: "PLA",
    name: "Red",
    colors: ["FF0000"],
    location: null,
    archived: false,
    ...over,
  } as CommonSpool;
}

describe("organize", () => {
  test("orders by target shelf, with unplaced spools last and archived left out", () => {
    const state = {
      ...emptyOrganizeState(),
      plan: { "2": "Shelf - Tier 2", "3": "Shelf - Tier 10" },
    };
    const cards = organizeCards(
      [spool("1"), spool("3"), spool("2"), spool("4", { archived: true })],
      state,
    );
    expect(cards.map((card) => card.spool.sourceId)).toEqual(["2", "3", "1"]);
  });

  test("remembers answers, and asks again when the target moves", () => {
    let state = emptyOrganizeState();
    const spools = [spool("1", { location: "A" })];
    const [card] = organizeCards(spools, state);
    state = decideOrganizeCard(state, card!, "missing", new Date("2026-01-01T00:00:00Z"));
    const saved = parseOrganizeState(serializeOrganizeState(state));
    expect(organizeSummary(organizeCards(spools, saved)).missing).toBe(1);
    expect(organizeCards(spools, { ...saved, plan: { "spoolman:1": "B" } })[0]!.status).toBe(
      "pending",
    );
    expect(organizeCards(spools, clearOrganizeDecision(saved, card!.key))[0]!.status).toBe(
      "pending",
    );
  });

  test("reads plan CSVs and rejects ones without the columns", () => {
    expect(parseOrganizePlan('ID,Suggested Spoolman Location\n7,"Wall, Tier 1"\n8,\n')).toEqual({
      "7": "Wall, Tier 1",
    });
    expect(parseOrganizePlan("service,id,location\nSpoolman,7,A\n")).toEqual({ "spoolman:7": "A" });
    expect(() => parseOrganizePlan("name\nx\n")).toThrow("ID column");
    expect(() => parseOrganizeState("{}")).toThrow("organize progress");
  });

  test("finds spools by every word", () => {
    const cards = organizeCards([spool("1"), spool("2", { name: "Blue" })], emptyOrganizeState());
    expect(findOrganizeCards(cards, "pla blue").map((card) => card.spool.sourceId)).toEqual(["2"]);
  });
});

test("draws shelves, and a move leaves the saved storage alone", () => {
  let state = addStorage(emptyOrganizeState(), "Cart", {
    name: "Cart",
    arrangement: "shelf",
    tiers: 1,
    rows: 2,
    slots: 2,
  });
  state = { ...state, plan: { "1": "Wall - Tier 1, Slot 2", "2": "Dry - Box Set - Box 1" } };
  const spools = [spool("1"), spool("2")];
  const names = (next: typeof state) =>
    organizeShelves(organizeCards(spools, next), next.layout).flatMap((shelf) =>
      shelf.tiers.flatMap(({ slots }) =>
        slots.map((slot) => `${slot.location}:${slot.cards.length}`),
      ),
    );
  expect(names(state)).toContain("Cart - Tier 1, Row B, Slot 2:0");
  expect(names(state)).toContain("Wall - Tier 1, Slot 2:1");
  const moved = moveOrganizeSpool(state, "spoolman:1", "Cart - Tier 1, Row A, Slot 1");
  expect(moved.layout).toEqual(state.layout);
  expect(names(moved)).toContain("Cart - Tier 1, Row A, Slot 1:1");
  // An old location outside the storage shows only while a spool is still there.
  expect(names(moved).some((name) => name.startsWith("Wall"))).toBe(false);
  expect(names(moved)).toContain("Dry - Box Set - Box 1:1");
  expect(() => addStorage(state, " ", storageTypes(state)[0]!)).toThrow("name");
});

test("keeps user storage types and removes only empty storage", () => {
  const rack = { name: "Wine rack", arrangement: "boxes", tiers: 1, rows: 1, slots: 6 } as const;
  let state = saveStorageType(emptyOrganizeState(), rack);
  state = addStorage(state, "Closet", storageTypes(state).at(-1)!);
  state = parseOrganizeState(serializeOrganizeState(state));
  expect(organizeShelves([], state.layout)[0]!.tiers[0]!.slots).toHaveLength(6);
  expect(() => saveStorageType(state, { ...rack, name: "shelf" })).toThrow("built in");
  const full = organizeCards([spool("1", { location: "Closet - Box 2" })], state);
  expect(() => removeStorage(state, full, "Closet")).toThrow("Move the spools");
  expect(removeStorage(state, [], "Closet").layout).toEqual({});
});

test("starts a new session with the example room", () => {
  const shelves = organizeShelves([], defaultOrganizeState().layout);
  const slots = shelves.flatMap((shelf) => shelf.tiers.flatMap((tier) => tier.slots));
  expect(shelves).toHaveLength(18);
  expect(slots.filter((slot) => slot.location.startsWith("White Rolling Shelf"))).toHaveLength(60);
});

test("swaps in each template, and the blank slate forgets assigned places", () => {
  const planned = { ...defaultOrganizeState(), plan: { "1": "Somewhere" } };
  for (const template of STORAGE_TEMPLATES) {
    const next = applyStorageTemplate(planned, template.id);
    expect(Object.keys(next.layout)).toHaveLength(template.units.length);
    expect(next.plan).toEqual(template.id === "blank" ? {} : planned.plan);
  }
  expect(() => applyStorageTemplate(planned, "nope")).toThrow("Unknown template");
});

test("arranges by material and color, keeping PETG apart and placed spools still", () => {
  const two = { name: "Shelf", arrangement: "shelf", tiers: 3, rows: 1, slots: 2 } as const;
  const boxes = { name: "Dryboxes", arrangement: "boxes", tiers: 1, rows: 1, slots: 1 } as const;
  let state = addStorage(addStorage(emptyOrganizeState(), "Wall", two), "Dry", boxes);
  const spools = [
    spool("white", { material: "PLA", colors: ["FFFFFF"] }),
    spool("red", { material: "PLA+", colors: ["FF0000"] }),
    spool("petg", { material: "PETG", colors: ["FF0000"] }),
    spool("tpu", { material: "TPU", colors: ["FF0000"] }),
    spool("kept", { material: "PETG", location: "Wall - Tier 3, Slot 1" }),
  ];
  const before = organizeCards(spools, state);
  state = decideOrganizeCard(
    state,
    before.find((c) => c.spool.sourceId === "kept")!,
    "placed",
    new Date(0),
  );
  const result = arrangeOrganizeSpools(state, organizeCards(spools, state));
  const where = Object.fromEntries(
    organizeCards(spools, result.state).map((card) => [card.spool.sourceId, card.target]),
  );
  expect(where).toEqual({
    red: "Wall - Tier 1, Slot 1",
    white: "Wall - Tier 1, Slot 2",
    petg: "Wall - Tier 3, Slot 2",
    kept: "Wall - Tier 3, Slot 1",
    tpu: "Dry - Box 1",
  });
  expect(result.unplaced).toBe(0);
  expect(arrangeOrganizeSpools(emptyOrganizeState(), before).unplaced).toBe(5);
});

test("fills a bin only to its capacity and draws it as one slot", () => {
  const bin = { name: "Tub", arrangement: "bin", tiers: 1, rows: 1, slots: 2 } as const;
  const state = addStorage(emptyOrganizeState(), "Tub", bin);
  const spools = [spool("1"), spool("2"), spool("3")];
  const result = arrangeOrganizeSpools(state, organizeCards(spools, state));
  expect(result.unplaced).toBe(1);
  const [tier] = organizeShelves(organizeCards(spools, result.state), result.state.layout)[0]!
    .tiers;
  expect(tier).toMatchObject({ capacity: 2, slots: [{ location: "Tub" }] });
  expect(tier!.slots[0]!.cards).toHaveLength(2);
});

test("never arranges into tiers or slots the saved storage does not have", () => {
  const two = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 2 } as const;
  let state = addStorage(emptyOrganizeState(), "S", two);
  const spools = [
    spool("old", { location: "S - Tier 9, Slot 40" }),
    spool("past", { location: "S - Tier 1, Slot 15" }),
    spool("3"),
    spool("4"),
  ];
  state = decideOrganizeCard(
    state,
    organizeCards(spools, state).find((card) => card.spool.sourceId === "past")!,
    "placed",
    new Date(0),
  );
  const result = arrangeOrganizeSpools(state, organizeCards(spools, state));
  const targets = organizeCards(spools, result.state)
    .filter((card) => card.spool.sourceId !== "past")
    .map((card) => card.target)
    .filter(Boolean);
  expect(targets.toSorted()).toEqual(["S - Tier 1, Slot 1", "S - Tier 1, Slot 2"]);
  expect(result.unplaced).toBe(1);
});

test("does not arrange into units that were never added as storage", () => {
  const one = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 1 } as const;
  const state = {
    ...addStorage(emptyOrganizeState(), "S", one),
    // What older versions saved after a move: old locations as units without a type.
    layout: { S: { "Tier 1": 1 }, Garage: { "": 0 } },
  };
  const spools = [spool("1", { location: "Garage" }), spool("2"), spool("3", { material: "TPU" })];
  const result = arrangeOrganizeSpools(state, organizeCards(spools, state));
  const targets = organizeCards(spools, result.state).map((card) => card.target);
  expect(targets.filter(Boolean)).toEqual(["S - Tier 1, Slot 1"]);
  expect(result.unplaced).toBe(2);
});
