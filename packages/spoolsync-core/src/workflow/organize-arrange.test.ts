import { describe, expect, test } from "bun:test";

import type { CommonSpool } from "../core/model";
import { emptyOrganizeState, organizeCards, type OrganizeState } from "./organize";
import { arrangeOrganizeSpools, type ArrangeStrategy } from "./organize-arrange";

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
  test("material-color (default) places most common material family first, then sorts by color", () => {
    const spools = [
      spool("petg-red", { material: "PETG", vendor: "Acme", colors: ["FF0000"] }),
      spool("pla-blue", { material: "PLA", vendor: "Bambu", colors: ["0000FF"] }),
      spool("pla-red", { material: "PLA-Matte", vendor: "Acme", colors: ["FF0000"] }),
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
      spool("acme-pla-red", { vendor: "Acme", material: "PLA-Silk", colors: ["FF0000"] }),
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
    expect(result.unplacedBreakdown).toEqual({ dry: 2, open: 1 });
  });
});
