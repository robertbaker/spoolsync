import { describe, expect, test } from "bun:test";

import type { CommonSpool } from "../../core/model";
import { arrangeOrganizeSpools, suggestOrganizeSpot } from "./arrange";
import {
  clearOrganizeDecision,
  clearOrganizePlan,
  decideOrganizeCard,
  decideOrganizeCards,
  emptyOrganizeState,
  estimatedFilamentMeters,
  findOrganizeCards,
  formatOrganizeMoves,
  isOrganizeMove,
  organizeCards,
  organizeSummary,
  parseOrganizePlan,
  parseOrganizeState,
  resetOrganizeDecisions,
  serializeOrganizePlan,
  serializeOrganizeState,
  spoolFillPercent,
  type OrganizeState,
} from "./organize";
import {
  addStorage,
  applyStorageTemplate,
  STORAGE_TEMPLATES,
  defaultOrganizeState,
  duplicateStorage,
  emptyStorage,
  importTigertagRacks,
  moveOrganizeSpool,
  moveStorageUnit,
  organizeShelves,
  removeStorage,
  renameStorage,
  saveStorageType,
  shelfStats,
  shelfSizes,
  storageTypes,
  swapOrganizeSpools,
  toggleLockedSlot,
} from "./shelves";

test("shelf sizes preserve literal unit and tier names", () => {
  const sizes = shelfSizes([], { constructor: { toString: 3 } });
  expect(Object.keys(sizes)).toEqual(["constructor"]);
  expect(Object.entries(sizes["constructor"]!)).toEqual([["toString", 3]]);
});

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

  test("rejects a malformed quoted location without swallowing the next spool", () => {
    expect(() => parseOrganizePlan('ID,Location\n1,"Shelf A\n2,Shelf B')).toThrow(
      "malformed quoting",
    );
    expect(parseOrganizePlan('ID,Location\n1,"Shelf A\nTier 1"\n2,Shelf B')).toEqual({
      "1": "Shelf A\nTier 1",
      "2": "Shelf B",
    });
  });

  test("uses only saved plan entries for spool IDs that match object properties", () => {
    const spools = [spool("constructor", { location: "Existing shelf" }), spool("__proto__")];
    const state = emptyOrganizeState();
    expect(organizeCards(spools, state).map((card) => card.target)).toEqual(["Existing shelf", ""]);

    const plan = parseOrganizePlan("ID,Location\nconstructor,Shelf A\n__proto__,Shelf B");
    expect(organizeCards(spools, { ...state, plan }).map((card) => card.target)).toEqual([
      "Shelf A",
      "Shelf B",
    ]);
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

test("serializes a storage plan CSV that parses back cleanly", () => {
  const state = {
    ...emptyOrganizeState(),
    plan: { "spoolman:1": "Shelf - Tier 1, Slot 1" },
  };
  const spools = [spool("1", { location: "Old Box" }), spool("2")];
  const cards = organizeCards(spools, state);
  const csv = serializeOrganizePlan(cards);
  expect(parseOrganizePlan(csv)).toEqual({ "spoolman:1": "Shelf - Tier 1, Slot 1" });
});

test("a plan CSV keeps inventory text from being read as a spreadsheet formula", () => {
  const spools = [spool("1", { location: "Old Box", name: '=HYPERLINK("http://x")' })];
  const state = { ...emptyOrganizeState(), plan: { "spoolman:1": "-1 Shelf" } };
  const csv = serializeOrganizePlan(organizeCards(spools, state));
  expect(csv).toContain("\"'=HYPERLINK");
  expect(csv).toContain("'-1 Shelf");
  expect(parseOrganizePlan(csv)).toEqual({ "spoolman:1": "-1 Shelf" });
});

test("a spool the arrange step cleared stays cleared after a plan CSV round trip", () => {
  const spools = [spool("1", { location: "Old Box" }), spool("2")];
  const state = { ...emptyOrganizeState(), plan: { "spoolman:1": "" } };
  const csv = serializeOrganizePlan(organizeCards(spools, state));
  const plan = parseOrganizePlan(csv);
  expect(plan).toEqual({ "spoolman:1": "" });
  const back = organizeCards(spools, { ...emptyOrganizeState(), plan });
  expect(back.find((card) => card.spool.sourceId === "1")!.target).toBe("");
});

test("batch decides, resets decisions, clears plan, and swaps spools", () => {
  let state: OrganizeState = {
    ...emptyOrganizeState(),
    plan: { "spoolman:1": "Shelf - Tier 1, Slot 1", "spoolman:2": "Shelf - Tier 1, Slot 2" },
  };
  const spools = [spool("1"), spool("2")];
  let cards = organizeCards(spools, state);
  state = decideOrganizeCards(state, cards, "placed", new Date("2026-01-01T00:00:00Z"));
  expect(organizeSummary(organizeCards(spools, state)).placed).toBe(2);

  cards = organizeCards(spools, state);
  state = swapOrganizeSpools(state, cards[0]!, cards[1]!);
  expect(state.plan["spoolman:1"]).toBe("Shelf - Tier 1, Slot 2");
  expect(state.plan["spoolman:2"]).toBe("Shelf - Tier 1, Slot 1");
  // Moving changes the target, so decisions are pending again.
  expect(organizeSummary(organizeCards(spools, state)).pending).toBe(2);

  state = decideOrganizeCards(
    state,
    organizeCards(spools, state),
    "placed",
    new Date("2026-01-01T00:00:00Z"),
  );
  state = resetOrganizeDecisions(state);
  expect(organizeSummary(organizeCards(spools, state)).pending).toBe(2);

  state = clearOrganizePlan(state);
  expect(state.plan).toEqual({});
});

test("empties and renames storage units and detects planned moves", () => {
  let state = addStorage(emptyOrganizeState(), "Shelf A", storageTypes(emptyOrganizeState())[0]!);
  state = {
    ...state,
    plan: { "spoolman:1": "Shelf A - Tier 1, Slot 1" },
  };
  const spools = [
    spool("1", { location: "Old Box" }),
    spool("2", { location: "Shelf A - Tier 1, Slot 2" }),
  ];
  const cards = organizeCards(spools, state);
  expect(cards.map((card) => isOrganizeMove(card))).toEqual([true, false]);

  const renamed = renameStorage(state, "Shelf A", "Wall Rack", cards);
  expect(renamed.layout["Wall Rack"]).toEqual(state.layout["Shelf A"]);
  expect(renamed.layout["Shelf A"]).toBeUndefined();
  expect(renamed.unitTypes["Wall Rack"]).toBe("Shelf");
  expect(renamed.plan["spoolman:1"]).toBe("Wall Rack - Tier 1, Slot 1");
  expect(organizeCards(spools, renamed).find(({ key }) => key === "spoolman:2")?.target).toBe(
    "Wall Rack - Tier 1, Slot 2",
  );
  expect(() => renameStorage(renamed, "Wall Rack", "Wall Rack - Tier 1")).toThrow("name");

  const emptied = emptyStorage(renamed, organizeCards(spools, renamed), "Wall Rack");
  expect(emptied.plan["spoolman:1"]).toBe("");
  expect(emptied.plan["spoolman:2"]).toBe("");
  expect(() => removeStorage(emptied, organizeCards(spools, emptied), "Wall Rack")).not.toThrow();
});

test("renaming a storage unit keeps the check-off answers for its spools", () => {
  const type = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 3 } as const;
  let state = addStorage(emptyOrganizeState(), "Old", type);
  state = { ...state, plan: { "spoolman:1": "Old - Tier 1, Slot 1" } };
  const spools = [spool("1")];
  state = decideOrganizeCard(state, organizeCards(spools, state)[0]!, "placed", new Date(0));

  const renamed = renameStorage(state, "Old", "New", organizeCards(spools, state));

  expect(organizeCards(spools, renamed)[0]!.status).toBe("placed");
});

test("arranges all spools including placed ones when keepPlaced is false", () => {
  const one = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 3 } as const;
  let state = addStorage(emptyOrganizeState(), "S", one);
  state = { ...state, plan: { "spoolman:1": "S - Tier 1, Slot 3" } };
  const spools = [spool("1"), spool("2")];
  state = decideOrganizeCard(state, organizeCards(spools, state)[0]!, "placed", new Date(0));

  const kept = arrangeOrganizeSpools(state, organizeCards(spools, state));
  expect(kept.state.plan["spoolman:1"]).toBe("S - Tier 1, Slot 3");

  const rearranged = arrangeOrganizeSpools(state, organizeCards(spools, state), {
    keepPlaced: false,
  });
  expect(rearranged.state.plan["spoolman:1"]).toBe("S - Tier 1, Slot 1");
  expect(rearranged.state.plan["spoolman:2"]).toBe("S - Tier 1, Slot 2");
});

test("formats planned moves as a plain-text checklist", () => {
  const state = {
    ...emptyOrganizeState(),
    plan: { "spoolman:1": "Shelf A - Tier 1, Slot 1", "spoolman:2": "Shelf A - Tier 1, Slot 2" },
  };
  const spools = [
    spool("1", { location: "Old Box" }),
    spool("2", { location: "Shelf A - Tier 1, Slot 2" }),
  ];
  expect(formatOrganizeMoves(organizeCards(spools, state))).toBe(
    "[ ] #1 Acme PLA Red: Old Box -> Shelf A - Tier 1, Slot 1",
  );
});

test("locks slots against arrange, imports TigerTag racks, and estimates filament length", () => {
  let state = importTigertagRacks(emptyOrganizeState(), [
    { name: "Main Rack", level: 2, position: 3 },
    { name: "AMS 1", level: 1, position: 4, printer: { brand: "bambu", id: "p1", unit: 0 } },
  ]);
  expect(Object.keys(state.layout)).toEqual(["Main Rack"]);
  expect(state.layout["Main Rack"]).toEqual({ "Tier 1": 3, "Tier 2": 3 });
  // A rack with unusable dimensions is skipped instead of aborting the import.
  const lenient = importTigertagRacks(emptyOrganizeState(), [
    { name: "Bad Level", level: Number.NaN, position: 3 },
    { name: "Bad Depth", level: 1, position: 3, depth: Number.NaN },
    { name: "Good Rack", level: 1, position: 3 },
  ]);
  expect(Object.keys(lenient.layout)).toEqual(["Good Rack"]);

  state = toggleLockedSlot(state, "Main Rack - Tier 1, Slot 1");
  expect(state.lockedSlots).toEqual(["Main Rack - Tier 1, Slot 1"]);

  const spools = [
    spool("1", {
      colors: ["1111AA"],
      remainingWeight: 500,
      initialWeight: 1000,
      density: 1.24,
      diameter: 1.75,
    }),
    spool("2", { colors: ["CCCCFF"], remainingWeight: 0, initialWeight: 1000 }),
  ];
  const shelvesBefore = organizeShelves(
    organizeCards(spools, state),
    state.layout,
    state.lockedSlots,
  );
  expect(shelvesBefore[0]!.tiers[0]!.slots[0]!.locked).toBe(true);

  const arranged = arrangeOrganizeSpools(state, organizeCards(spools, state), { skipEmpty: true });
  expect(arranged.state.plan["spoolman:1"]).toBe("Main Rack - Tier 1, Slot 2");
  expect(arranged.state.plan["spoolman:2"]).toBe("");

  expect(estimatedFilamentMeters(spools[0]!)).toBe(168);
  expect(spoolFillPercent(spools[0]!)).toBe(50);
  expect(estimatedFilamentMeters(spools[1]!)).toBeNull();

  const arrangedCards = organizeCards(spools, arranged.state);
  const stats = shelfStats(
    organizeShelves(arrangedCards, arranged.state.layout, arranged.state.lockedSlots),
    arrangedCards,
  );
  expect(stats).toEqual({
    units: 1,
    totalSlots: 6,
    lockedSlots: 1,
    lockedEmpty: 1,
    usableSlots: 5,
    filledSlots: 1,
    freeSlots: 4,
    fillPercent: 20,
    depletedCount: 1,
  });
});

test("an imported slot beyond saved storage does not invent capacity or empty cells", () => {
  const layout = { Rack: { "Tier 1": 2 } };
  const cards = organizeCards([spool("1", { location: "Rack - Tier 1, Slot 1000000" })], {
    ...emptyOrganizeState(),
    layout,
  });
  const shelves = organizeShelves(cards, layout);
  const slots = shelves[0]!.tiers[0]!.slots;
  expect(slots.map(({ slot }) => slot)).toEqual([1, 2, 1000000]);
  expect(slots[2]).toMatchObject({ outsideLayout: true, cards: [cards[0]] });
  expect(shelfStats(shelves, cards)).toMatchObject({ totalSlots: 2, freeSlots: 2 });
});

test("an overfilled bin does not consume free slots elsewhere", () => {
  const layout = { Tote: { "": 1 }, Rack: { "Tier 1": 1 } };
  const state = { ...emptyOrganizeState(), layout };
  const cards = organizeCards(
    [spool("1", { location: "Tote" }), spool("2", { location: "Tote" })],
    state,
  );
  const shelves = organizeShelves(cards, layout);
  expect(shelfStats(shelves, cards)).toMatchObject({
    filledSlots: 1,
    freeSlots: 1,
    fillPercent: 50,
  });
  expect(shelves.find(({ unit }) => unit === "Tote")?.tiers[0]?.slots[0]?.cards).toHaveLength(2);
});

test("orders shelves by unitOrder, moves units, and preserves order on rename and remove", () => {
  const shelf = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 2 } as const;
  let state = addStorage(emptyOrganizeState(), "Alpha", shelf);
  state = addStorage(state, "Beta", shelf);
  state = addStorage(state, "Gamma", shelf);
  state = addStorage(state, "Delta", shelf);

  // Explicit unitOrder comes first, remaining units follow in the order they were added.
  expect(organizeShelves([], state.layout, [], ["Gamma", "Alpha"]).map((s) => s.unit)).toEqual([
    "Gamma",
    "Alpha",
    "Beta",
    "Delta",
  ]);

  // Without unitOrder, shelves follow the order units were added, as auto-arrange fills them.
  expect(organizeShelves([], state.layout).map((s) => s.unit)).toEqual([
    "Alpha",
    "Beta",
    "Gamma",
    "Delta",
  ]);

  // Moving without currentUnits uses current display order; moving out of bounds is a no-op.
  expect(moveStorageUnit(state, "Alpha", -1).unitOrder).toEqual([]);
  expect(moveStorageUnit(state, "Delta", 1).unitOrder).toEqual([]);
  expect(moveStorageUnit(state, "Gamma", 1).unitOrder).toEqual(["Alpha", "Beta", "Delta", "Gamma"]);

  state = moveStorageUnit(state, "Gamma", -1);
  expect(state.unitOrder).toEqual(["Alpha", "Gamma", "Beta", "Delta"]);

  // currentUnits overrides the base list when provided.
  const custom = moveStorageUnit(state, "Beta", -1, ["Alpha", "Beta", "Gamma"]);
  expect(custom.unitOrder).toEqual(["Beta", "Alpha", "Gamma"]);

  // Rename updates unitOrder in place without changing relative position.
  const renamed = renameStorage(state, "Gamma", "Closet");
  expect(renamed.unitOrder).toEqual(["Alpha", "Closet", "Beta", "Delta"]);
  expect(organizeShelves([], renamed.layout, [], renamed.unitOrder).map((s) => s.unit)).toEqual([
    "Alpha",
    "Closet",
    "Beta",
    "Delta",
  ]);

  // Remove drops the unit from unitOrder cleanly.
  const removed = removeStorage(renamed, [], "Closet");
  expect(removed.unitOrder).toEqual(["Alpha", "Beta", "Delta"]);

  // Auto-arrange fills units in unitOrder first.
  const arranged = arrangeOrganizeSpools(
    {
      ...emptyOrganizeState(),
      layout: state.layout,
      unitTypes: state.unitTypes,
      unitOrder: ["Gamma", "Alpha"],
    },
    organizeCards([spool("1"), spool("2")], state),
  );
  expect(arranged.state.plan["spoolman:1"]).toBe("Gamma - Tier 1, Slot 1");
});

test("renaming a storage unit keeps its default auto-arrange priority", () => {
  const shelf = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 1 } as const;
  const state = addStorage(addStorage(emptyOrganizeState(), "First", shelf), "Second", shelf);
  const renamed = renameStorage(state, "First", "Wall Rack");
  const cards = organizeCards([spool("1")], renamed);
  expect(arrangeOrganizeSpools(renamed, cards).state.plan["spoolman:1"]).toBe(
    "Wall Rack - Tier 1, Slot 1",
  );
  const numbered = renameStorage(state, "Second", "2");
  expect(arrangeOrganizeSpools(numbered, cards).state.plan["spoolman:1"]).toBe(
    "First - Tier 1, Slot 1",
  );
});

test("duplicates storage units with auto-generated or explicit names right after the source", () => {
  const shelf = { name: "Shelf", arrangement: "shelf", tiers: 2, rows: 1, slots: 4 } as const;
  let state = addStorage(emptyOrganizeState(), "Alpha", shelf);
  state = addStorage(state, "Beta", shelf);

  const copy1 = duplicateStorage(state, "Alpha");
  expect(copy1.layout["Alpha (copy)"]).toEqual(state.layout["Alpha"]);
  expect(copy1.unitTypes["Alpha (copy)"]).toBe("Shelf");
  expect(copy1.unitOrder).toEqual(["Alpha", "Alpha (copy)", "Beta"]);

  const copy2 = duplicateStorage(copy1, "Alpha");
  expect(copy2.layout["Alpha (copy 2)"]).toEqual(state.layout["Alpha"]);
  expect(copy2.unitOrder).toEqual(["Alpha", "Alpha (copy 2)", "Alpha (copy)", "Beta"]);

  const named = duplicateStorage(copy2, "Beta", "  Beta West  ");
  expect(named.layout["Beta West"]).toEqual(state.layout["Beta"]);
  expect(named.unitOrder).toEqual(["Alpha", "Alpha (copy 2)", "Alpha (copy)", "Beta", "Beta West"]);

  expect(() => duplicateStorage(named, "Missing")).toThrow("Unknown storage unit");
  expect(() => duplicateStorage(named, "Alpha", "Bad - Tier 1")).toThrow("name");
  expect(() => duplicateStorage(named, "Alpha", "Beta")).toThrow("already exists");
});

test("renameStorage rewrites lockedSlots and removeStorage cleans them up", () => {
  const shelf = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 2 } as const;
  let state = addStorage(emptyOrganizeState(), "Alpha", shelf);
  state = { ...state, lockedSlots: ["Alpha - Tier 1, Slot 2", "Other - Tier 1, Slot 1"] };

  const renamed = renameStorage(state, "Alpha", "Main Rack");
  expect(renamed.lockedSlots).toEqual(["Main Rack - Tier 1, Slot 2", "Other - Tier 1, Slot 1"]);

  const removed = removeStorage(renamed, [], "Main Rack");
  expect(removed.lockedSlots).toEqual(["Other - Tier 1, Slot 1"]);
});

test("a suggested spot is not taken by other spools that have no location", () => {
  const type = { name: "Shelf", arrangement: "shelf", tiers: 1, rows: 1, slots: 1 } as const;
  const state = addStorage(emptyOrganizeState(), "S", type);
  const cards = organizeCards([spool("1"), spool("2")], state);

  expect(suggestOrganizeSpot(state, cards, "spoolman:2")).toBe("S - Tier 1, Slot 1");
});
