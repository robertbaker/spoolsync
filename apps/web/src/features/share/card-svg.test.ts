import { describe, expect, test } from "bun:test";

import type { FilamentShare, InventoryShare } from "@spoolsync/core/workflow";

import { CARD_STYLES, cardStyle, renderCard, sparklinePath } from "./card-svg";

const weight = (grams: number) => `${grams} g`;
const card: FilamentShare = {
  kind: "filament",
  brand: '<script>&"',
  material: "PLA",
  name: "Sunset\u0001",
  finish: null,
  colors: ["FF8800", "2200FF"],
  diameter: 1.75,
  density: null,
  nozzle: [200, 220],
  bed: [60, 60],
  td: null,
  remaining: 500,
  initial: 1000,
  price: null,
};
const stats: InventoryShare = {
  kind: "stats",
  date: "2026-12-11",
  spools: 2,
  remaining: 950,
  unknownWeights: 0,
  brands: 1,
  materials: 1,
  colors: 1,
  runningLow: 0,
  spend: null,
  detail: null,
};

describe("share card SVG", () => {
  test("every style escapes text and drops characters XML cannot carry", () => {
    for (const { id } of CARD_STYLES) {
      const { svg, description } = renderCard(card, id, weight);
      expect(svg).not.toContain("<script>");
      expect(svg).toContain("&lt;SCRIPT&gt;".slice(0, 4));
      expect(svg).not.toContain("\u0001");
      expect(svg).not.toContain("NaN");
      expect(description).toContain("500 g left · 50%");
      expect(description).toContain("Nozzle 200–220 °C");
      expect(description).toContain("Bed 60 °C");
    }
  });

  test("a detailed stats card grows with its sections", () => {
    const totals = renderCard(stats, "swatch", weight);
    const detailed = renderCard(
      {
        ...stats,
        detail: {
          materials: [{ label: "PLA", grams: 950, spools: 2 }],
          brands: [],
          swatches: [{ hex: "FF8800", spools: 2 }],
          fill: [1, 0, 0, 0, 1],
          trend: [1000, 950],
        },
      },
      "swatch",
      weight,
    );
    expect(detailed.height).toBeGreaterThan(totals.height);
    expect(detailed.svg).toContain("Remaining filament over time");
    expect(detailed.svg).not.toContain("NaN");
    expect(detailed.description).toContain("By material: PLA 950 g");
  });

  test("long totals and color lists are never cut mid-value", () => {
    const totals = renderCard({ ...stats, spend: "CA$1,234,567.89" }, "swatch", weight);
    expect(totals.svg).toContain(">CA$1,234,567.89</text>");

    const colors = ["111111", "222222", "333333", "444444", "555555"];
    const { svg } = renderCard({ ...card, colors }, "swatch", weight);
    expect(svg).toContain(">#111111 #222222 #333333 #444444 +1</text>");
  });

  test("sparklines need two points and stay flat for a flat series", () => {
    expect(sparklinePath([5], 0, 0, 10, 10)).toBeNull();
    expect(sparklinePath([5, 5], 0, 0, 10, 10)?.path).toBe("M0.0 5.0 L10.0 5.0");
  });

  test("unknown styles fall back to the first", () => {
    expect(cardStyle("nope")).toBe("swatch");
    expect(cardStyle("spec")).toBe("spec");
  });
});
