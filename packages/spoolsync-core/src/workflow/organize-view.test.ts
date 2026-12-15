import { describe, expect, it } from "bun:test";

import { makeSpool } from "../core/testing";
import { organizeCards } from "./organize";
import { ARRANGE_PRESETS } from "./organize-arrange";
import { defaultOrganizeState } from "./organize-shelves";
import {
  countMaterialFamilies,
  filterOrganizeCards,
  isHighlighted,
  matchArrangePreset,
  toggleLockedTier,
} from "./organize-view";

const cards = organizeCards(
  [
    makeSpool("spoolman", "1", { material: "PLA-CF", remainingWeight: 150 }),
    makeSpool("spoolman", "2", { material: "pla", remainingWeight: 900 }),
    makeSpool("spoolman", "3", { material: "PETG", remainingWeight: 0 }),
  ],
  defaultOrganizeState(),
);
const none = { matches: null, material: null, color: null, low: false };

describe("organize view", () => {
  it("filters by status and placement", () => {
    expect(filterOrganizeCards(cards, "all")).toHaveLength(3);
    expect(filterOrganizeCards(cards, "pending")).toHaveLength(3);
    expect(filterOrganizeCards(cards, "placed")).toHaveLength(0);
    expect(filterOrganizeCards(cards, "unplaced")).toHaveLength(3);
  });

  it("counts material families, most common first", () => {
    expect(countMaterialFamilies(cards)).toEqual([
      ["PLA", 2],
      ["PETG", 1],
    ]);
  });

  it("requires every active highlight", () => {
    const low = cards.filter((card) => isHighlighted(card, { ...none, low: true }));
    expect(low.map((card) => card.spool.sourceId)).toEqual(["1"]);
    expect(cards.some((card) => isHighlighted(card, { ...none, matches: new Set() }))).toBe(false);
  });

  it("names the preset a configuration matches", () => {
    const preset = ARRANGE_PRESETS["material-color"];
    expect(matchArrangePreset({ ...preset, neutralsBack: true })).toBe("material-color");
    expect(matchArrangePreset({ grouping: "none", sortBy: [] })).toBe("custom");
  });

  it("locks a partly locked tier, then unlocks it", () => {
    const [first, second] = ["A - Tier 1, Slot 1", "A - Tier 1, Slot 2"] as const;
    const state = { ...defaultOrganizeState(), lockedSlots: [first] };
    const locked = toggleLockedTier(state, [first, second]);
    expect(locked).toMatchObject({ locked: true, state: { lockedSlots: [first, second] } });
    const unlocked = toggleLockedTier(locked.state, [first, second]);
    expect(unlocked).toMatchObject({ locked: false, state: { lockedSlots: [] } });
  });
});
