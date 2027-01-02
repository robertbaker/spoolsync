import { describe, expect, test } from "bun:test";

import type { CommonSpool } from "../../core/model";
import { arrangeOrganizeSpools, suggestOrganizeSpot, type ArrangeStrategy } from "./arrange";
import { emptyOrganizeState, organizeCards, type OrganizeState } from "./organize";

function spool(sourceId: string, over: Partial<CommonSpool> = {}): CommonSpool {
  return {
    source: "spoolman",
    sourceId,
    vendor: "Acme",
    material: "PLA",
    name: `Spool ${sourceId}`,
    colors: ["FF0000"],
    location: null,
    archived: false,
    remainingWeight: 500,
    ...over,
  } as CommonSpool;
}

function rackState(rows: Record<string, number>): OrganizeState {
  return {
    ...emptyOrganizeState(),
    unitTypes: { Rack: "rack" },
    layout: { Rack: rows },
  };
}

function arrangeKeys(
  spools: CommonSpool[],
  rows: Record<string, number>,
  strategy?: ArrangeStrategy,
): Record<string, string> {
  const state = rackState(rows);
  const cards = organizeCards(spools, state);
  return arrangeOrganizeSpools(state, cards, strategy ? { strategy } : {}).state.plan;
}

describe("arrangeOrganizeSpools strategies", () => {
  test("base-material grouping keeps PA6 and PA12 on separate tiers", () => {
    const state: OrganizeState = {
      ...rackState({ "Tier 1": 4, "Tier 2": 4 }),
      arrangeConfig: {
        grouping: "base-material",
        sortBy: ["material-az"],
        neutralsBack: false,
        smallSpoolsToBins: false,
      },
    };
    const cards = organizeCards(
      [
        spool("pa6", { material: "PA6" }),
        spool("pa6-cf", { material: "PA6-CF" }),
        spool("pa12", { material: "PA12" }),
      ],
      state,
    );
    const { plan } = arrangeOrganizeSpools(state, cards).state;
    const tier = (id: string) => plan[`spoolman:${id}`]?.split(",")[0];
    expect(tier("pa6")).toBeDefined();
    expect(tier("pa12")).toBeDefined();
    expect(tier("pa6-cf")).toBe(tier("pa6"));
    expect(tier("pa12")).not.toBe(tier("pa6"));
  });

  test("a one-spool suggestion reserves other unconfirmed assignments", () => {
    const state = rackState({ "Tier 1": 2 });
    const cards = organizeCards(
      [spool("1"), spool("2", { location: "Rack - Tier 1, Slot 1" })],
      state,
    );
    expect(suggestOrganizeSpot(state, cards, "spoolman:1")).toBe("Rack - Tier 1, Slot 2");
    expect(state.plan).toEqual({});
  });

  test("material-color (default) places most common material family first, then sorts by color", () => {
    const spools = [
      spool("petg-red", { material: "PETG", vendor: "Acme", colors: ["FF0000"] }),
      spool("pla-blue", { material: "PLA", vendor: "Bambu", colors: ["0000FF"] }),
      spool("pla-red", { material: "PLA+", vendor: "Acme", colors: ["FF0000"] }),
    ];

    const defaultPlan = arrangeKeys(spools, { "Tier 1": 2, "Tier 2": 2 });
    const explicitPlan = arrangeKeys(spools, { "Tier 1": 2, "Tier 2": 2 }, "material-color");

    expect(defaultPlan).toEqual({
      "spoolman:pla-red": "Rack - Tier 1, Slot 1",
      "spoolman:pla-blue": "Rack - Tier 1, Slot 2",
      "spoolman:petg-red": "Rack - Tier 2, Slot 1",
    });
    expect(explicitPlan).toEqual(defaultPlan);
  });

  test("brand-material groups by vendor first, then material family and color", () => {
    const spools = [
      spool("bambu-pla-red", { vendor: "Bambu", material: "PLA", colors: ["FF0000"] }),
      spool("acme-petg-blue", { vendor: "Acme", material: "PETG", colors: ["0000FF"] }),
      spool("acme-pla-blue", { vendor: "Acme", material: "PLA", colors: ["0000FF"] }),
      spool("acme-pla-red", { vendor: "Acme", material: "PLA Pro", colors: ["FF0000"] }),
    ];

    const plan = arrangeKeys(spools, { "Tier 1": 2, "Tier 2": 3 }, "brand-material");

    expect(plan).toEqual({
      "spoolman:acme-petg-blue": "Rack - Tier 1, Slot 1",
      "spoolman:acme-pla-red": "Rack - Tier 2, Slot 1",
      "spoolman:acme-pla-blue": "Rack - Tier 2, Slot 2",
      "spoolman:bambu-pla-red": "Rack - Tier 2, Slot 3",
    });
  });

  test("weight-asc places lightest spools first, null weights last, and breaks ties by family, color, key", () => {
    const spools = [
      spool("unknown", { material: "PLA", colors: ["FF0000"], remainingWeight: null }),
      spool("heavy", { material: "PLA", colors: ["FF0000"], remainingWeight: 900 }),
      spool("tie-blue", { material: "PLA", colors: ["0000FF"], remainingWeight: 200 }),
      spool("tie-red", { material: "PLA", colors: ["FF0000"], remainingWeight: 200 }),
      spool("nearly-empty", { material: "PLA", colors: ["00FF00"], remainingWeight: 50 }),
    ];

    const plan = arrangeKeys(spools, { "Tier 1": 5 }, "weight-asc");

    expect(plan).toEqual({
      "spoolman:nearly-empty": "Rack - Tier 1, Slot 1",
      "spoolman:tie-red": "Rack - Tier 1, Slot 2",
      "spoolman:tie-blue": "Rack - Tier 1, Slot 3",
      "spoolman:heavy": "Rack - Tier 1, Slot 4",
      "spoolman:unknown": "Rack - Tier 1, Slot 5",
    });
  });

  test("custom dryMaterials routes matching material families to dryboxes first", () => {
    const state: OrganizeState = {
      ...emptyOrganizeState(),
      unitTypes: { Rack: "rack", Drybox: "boxes" },
      layout: { Rack: { "Tier 1": 2 }, Drybox: { Boxes: 1 } },
      dryMaterials: [" petg "],
    };
    const spools = [spool("pla-1", { material: "PLA" }), spool("petg-1", { material: "PETG-HF" })];
    const cards = organizeCards(spools, state);
    const result = arrangeOrganizeSpools(state, cards);

    expect(result.unplaced).toBe(0);
    expect(result.unplacedBreakdown).toEqual({ dry: 0, open: 0 });
    expect(result.state.plan).toEqual({
      "spoolman:pla-1": "Rack - Tier 1, Slot 1",
      "spoolman:petg-1": "Drybox - Box 1",
    });
  });

  test("unplacedBreakdown counts moisture-sensitive vs standard unplaced spools", () => {
    const state: OrganizeState = {
      ...emptyOrganizeState(),
      unitTypes: { Rack: "rack", Drybox: "boxes" },
      layout: { Rack: { "Tier 1": 1 }, Drybox: { Boxes: 1 } },
      dryMaterials: ["PETG"],
    };
    const spools = [
      spool("pla-1", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-2", { material: "PLA", colors: ["0000FF"] }),
      spool("tpu-1", { material: "TPU" }),
      spool("petg-1", { material: "PETG" }),
      spool("abs-1", { material: "ABS" }),
    ];
    const cards = organizeCards(spools, state);
    const result = arrangeOrganizeSpools(state, cards);

    expect(result.unplaced).toBe(3);
    expect(result.unplacedBreakdown).toEqual({ dry: 1, open: 2 });
    expect(result.state.plan["spoolman:petg-1"]).toBe("Drybox - Box 1");
  });

  test("material-az sorts materials alphabetically regardless of count", () => {
    const state = rackState({ "Tier 1": 3, "Tier 2": 3 });
    const spools = [
      spool("pla-1", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-2", { material: "PLA", colors: ["0000FF"] }),
      spool("abs-1", { material: "ABS", colors: ["00FF00"] }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state), {
      strategy: "material-az",
    });
    expect(result.state.plan).toEqual({
      "spoolman:abs-1": "Rack - Tier 1, Slot 1",
      "spoolman:pla-1": "Rack - Tier 2, Slot 1",
      "spoolman:pla-2": "Rack - Tier 2, Slot 2",
    });
  });

  test("color-material groups spools by color rainbow across materials on the same shelf row", () => {
    const state = rackState({ "Tier 1": 3 });
    const spools = [
      spool("petg-red", { material: "PETG", colors: ["FF0000"] }),
      spool("pla-blue", { material: "PLA", colors: ["0000FF"] }),
      spool("pla-red", { material: "PLA", colors: ["EE1111"] }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state), {
      strategy: "color-material",
    });
    expect(result.state.plan).toEqual({
      "spoolman:petg-red": "Rack - Tier 1, Slot 1",
      "spoolman:pla-red": "Rack - Tier 1, Slot 2",
      "spoolman:pla-blue": "Rack - Tier 1, Slot 3",
    });
  });

  test("weight-desc places fullest spools first and unknown weights last", () => {
    const state = rackState({ "Tier 1": 3 });
    const spools = [
      spool("low", { material: "PLA", remainingWeight: 120 }),
      spool("unknown", { material: "PLA", remainingWeight: null }),
      spool("full", { material: "PLA", remainingWeight: 950 }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state), {
      strategy: "weight-desc",
    });
    expect(result.state.plan).toEqual({
      "spoolman:full": "Rack - Tier 1, Slot 1",
      "spoolman:low": "Rack - Tier 1, Slot 2",
      "spoolman:unknown": "Rack - Tier 1, Slot 3",
    });
  });

  test("groups PLA, PLA+, PLA Plus, and PLA Pro together while keeping Matte, Silk, Glitter, Glow, and Water separate", () => {
    const state = rackState({
      "Tier 1": 4,
      "Tier 2": 2,
      "Tier 3": 2,
      "Tier 4": 2,
      "Tier 5": 2,
      "Tier 6": 2,
    });
    const spools = [
      spool("pla-plain", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-plus-sym", { material: "PLA+", colors: ["FF8800"] }),
      spool("pla-plus-word", { material: "PLA Plus", colors: ["FFFF00"] }),
      spool("pla-pro", { material: "PLA Pro", colors: ["00FF00"] }),
      spool("pla-matte", { material: "PLA Matte", colors: ["0000FF"] }),
      spool("pla-silk", { material: "Silk PLA", colors: ["8800FF"] }),
      spool("pla-glitter", { material: "PLA Glitter", colors: ["FF00FF"] }),
      spool("pla-glow", { material: "PLA Glow", colors: ["00FF88"] }),
      spool("pla-water", { material: "PLA Water", colors: ["FFFFFF"] }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state));
    const tierOf = (id: string) => result.state.plan[`spoolman:${id}`]!.split(",")[0];

    // All 4 standard PLA variants share Tier 1.
    expect(tierOf("pla-plain")).toBe("Rack - Tier 1");
    expect(tierOf("pla-plus-sym")).toBe("Rack - Tier 1");
    expect(tierOf("pla-plus-word")).toBe("Rack - Tier 1");
    expect(tierOf("pla-pro")).toBe("Rack - Tier 1");

    // Specialty finishes get their own separate tiers.
    const specialtyTiers = new Set([
      tierOf("pla-matte"),
      tierOf("pla-silk"),
      tierOf("pla-glitter"),
      tierOf("pla-glow"),
      tierOf("pla-water"),
    ]);
    expect(specialtyTiers.size).toBe(5);
    expect(specialtyTiers.has("Rack - Tier 1")).toBe(false);
  });

  test("supports custom grouping and sort ordering and reads state.arrangeConfig", () => {
    const state: OrganizeState = {
      ...rackState({ "Tier 1": 4, "Tier 2": 4 }),
      arrangeConfig: {
        grouping: "base-material",
        sortBy: ["color", "brand", "weight-desc"],
        neutralsBack: false,
        smallSpoolsToBins: false,
      },
    };
    const spools = [
      spool("pla-matte-blue", { vendor: "Acme", material: "PLA Matte", colors: ["0000FF"] }),
      spool("pla-plain-red", { vendor: "Bambu", material: "PLA", colors: ["FF0000"] }),
      spool("petg-green", { vendor: "Acme", material: "PETG", colors: ["00FF00"] }),
    ];

    // base-material groups PLA and PLA Matte together on Tier 1, sorted by color (Red then Blue).
    const baseResult = arrangeOrganizeSpools(state, organizeCards(spools, state));
    expect(baseResult.state.plan).toEqual({
      "spoolman:pla-plain-red": "Rack - Tier 1, Slot 1",
      "spoolman:pla-matte-blue": "Rack - Tier 1, Slot 2",
      "spoolman:petg-green": "Rack - Tier 2, Slot 1",
    });

    // exact-material separates PLA and PLA+ into different tiers.
    const exactSpools = [
      spool("pla", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-plus", { material: "PLA+", colors: ["0000FF"] }),
    ];
    const exactResult = arrangeOrganizeSpools(
      rackState({ "Tier 1": 2, "Tier 2": 2 }),
      organizeCards(exactSpools, rackState({ "Tier 1": 2, "Tier 2": 2 })),
      { grouping: "exact-material", sortBy: ["material-az", "color"] },
    );
    expect(exactResult.state.plan).toEqual({
      "spoolman:pla": "Rack - Tier 1, Slot 1",
      "spoolman:pla-plus": "Rack - Tier 2, Slot 1",
    });
  });

  test("neutralsBack places White, Black, and Gray standard PLA and duplicates on back rows", () => {
    const state = rackState({ "Tier 1, Row A": 3, "Tier 1, Row B": 4 });
    const spools = [
      spool("pla-white", { material: "PLA+", colors: ["FFFFFF"] }),
      spool("pla-black", { material: "PLA Pro", colors: ["111111"] }),
      spool("pla-red-1", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-red-2", { material: "PLA", colors: ["FF0000"] }),
      spool("pla-blue", { material: "PLA", colors: ["0000FF"] }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state), {
      neutralsBack: true,
    });
    expect(result.state.plan["spoolman:pla-red-1"]).toBe("Rack - Tier 1, Row A, Slot 1");
    expect(result.state.plan["spoolman:pla-blue"]).toBe("Rack - Tier 1, Row A, Slot 2");
    expect(result.state.plan["spoolman:pla-black"]).toContain("Row B");
    expect(result.state.plan["spoolman:pla-white"]).toContain("Row B");
    expect(result.state.plan["spoolman:pla-red-2"]).toBe("Rack - Tier 1, Row A, Slot 3");
  });

  test("reserves bin space for small spools when full-size spools can use boxes", () => {
    const state: OrganizeState = {
      ...emptyOrganizeState(),
      unitTypes: { Tote: "bin", Drybox: "boxes" },
      layout: { Tote: { "": 1 }, Drybox: { Boxes: 1 } },
    };
    const cards = organizeCards(
      [
        spool("nylon", { material: "PA", initialWeight: 1000 }),
        spool("mini", { material: "PLA", initialWeight: 250 }),
      ],
      state,
    );
    const result = arrangeOrganizeSpools(state, cards, {
      smallSpoolsToBins: true,
      sortBy: ["material-az"],
    });
    expect(result.unplaced).toBe(0);
    expect(result.state.plan).toEqual({
      "spoolman:mini": "Tote",
      "spoolman:nylon": "Drybox - Box 1",
    });
  });

  test("smallSpoolsToBins places <=250g spools in totes/bins only and never on shelves", () => {
    const state: OrganizeState = {
      ...emptyOrganizeState(),
      unitTypes: { Rack: "rack", Tote: "bin" },
      layout: { Rack: { "Tier 1": 4 }, Tote: { "": 1 } },
    };
    const spools = [
      spool("mini-1", { material: "PLA", initialWeight: 250, remainingWeight: 250 }),
      spool("mini-2", { material: "PLA", initialWeight: 250, remainingWeight: 200 }),
      spool("full-low", { material: "PLA", initialWeight: 1000, remainingWeight: 150 }),
    ];
    const result = arrangeOrganizeSpools(state, organizeCards(spools, state), {
      smallSpoolsToBins: true,
    });
    expect(result.state.plan["spoolman:mini-1"]).toBe("Tote");
    expect(result.state.plan["spoolman:mini-2"]).toBe("");
    expect(result.state.plan["spoolman:full-low"]).toBe("Rack - Tier 1, Slot 1");
    expect(result.unplaced).toBe(1);
    expect(result.unplacedBreakdown).toEqual({ dry: 1, open: 0 });
  });
});
