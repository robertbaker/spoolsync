import { describe, expect, test } from "bun:test";

import type { CommonSpool } from "../core/model";
import { emptyOrganizeState, organizeCards } from "./organize";
import { formatShelfLabelsHtml, formatSpoolStickersHtml } from "./organize-labels";
import { addStorage, organizeShelves } from "./organize-shelves";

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

describe("formatShelfLabelsHtml", () => {
  test("renders shelf-edge and bin labels with unit, tier, slots, materials, and spool counts", () => {
    let state = emptyOrganizeState();
    state = addStorage(state, "Rack A", {
      name: "Shelf",
      arrangement: "shelf",
      tiers: 2,
      rows: 1,
      slots: 3,
    });
    state = addStorage(state, "Tub 1", {
      name: "Tub or bin",
      arrangement: "bin",
      tiers: 1,
      rows: 1,
      slots: 12,
    });
    state = { ...state, lockedSlots: ["Rack A - Tier 1, Slot 2"] };

    const cards = organizeCards(
      [
        spool("1", { material: "PLA+", location: "Rack A - Tier 1, Slot 1" }),
        spool("2", { material: "PETG", colors: ["00FF00"], location: "Rack A - Tier 1, Slot 3" }),
        spool("3", { material: "ABS", colors: ["0000FF"], location: "Tub 1" }),
      ],
      state,
    );
    const shelves = organizeShelves(cards, state.layout, state.lockedSlots);
    const html = formatShelfLabelsHtml(shelves, cards);

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Rack A");
    expect(html).toContain("Tier 1");
    expect(html).toContain("Tier 2");
    expect(html).toContain("Slots 1–3");
    expect(html).toContain("2 spools");
    expect(html).toContain("0 spools");
    expect(html).toContain("PLA");
    expect(html).toContain("PETG");
    expect(html).toContain("Locked");
    expect(html).toContain("Tub 1");
    expect(html).toContain("Bin");
    expect(html).toContain("1 / 12 spools");
    expect(html).toContain("ABS");
    expect(html).toContain("2 units · 3 spools");
  });

  test("escapes HTML special characters in unit names and materials", () => {
    let state = emptyOrganizeState();
    state = addStorage(state, 'Rack <1> & "A"', {
      name: "Shelf",
      arrangement: "shelf",
      tiers: 1,
      rows: 1,
      slots: 2,
    });
    const cards = organizeCards(
      [spool("1", { material: "PLA", location: 'Rack <1> & "A" - Tier 1, Slot 1' })],
      state,
    );
    const shelves = organizeShelves(cards, state.layout);
    const html = formatShelfLabelsHtml(shelves, cards);

    expect(html).toContain("Rack &lt;1&gt; &amp; &quot;A&quot;");
    expect(html).not.toContain('<1> & "A"');
  });

  test("renders a deterministic scannable SVG barcode and code text on each label card", () => {
    let state = emptyOrganizeState();
    state = addStorage(state, "Rack A", {
      name: "Shelf",
      arrangement: "shelf",
      tiers: 2,
      rows: 1,
      slots: 2,
    });
    state = addStorage(state, "Tub 1", {
      name: "Tub or bin",
      arrangement: "bin",
      tiers: 1,
      rows: 1,
      slots: 8,
    });
    const cards = organizeCards([spool("1", { location: "Rack A - Tier 1, Slot 1" })], state);
    const shelves = organizeShelves(cards, state.layout);
    const html = formatShelfLabelsHtml(shelves, cards);

    expect(html).toContain('<svg class="barcode"');
    expect(html).toContain('aria-label="Barcode for Rack A - Tier 1"');
    expect(html).toContain('<span class="code-text">Rack A - Tier 1</span>');
    expect(html).toContain('aria-label="Barcode for Tub 1"');
    expect(html).toContain('<span class="code-text">Tub 1</span>');
    expect(formatShelfLabelsHtml(shelves, cards)).toBe(html);
  });

  test("handles empty shelves gracefully", () => {
    const html = formatShelfLabelsHtml([], []);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("No shelves or bins configured.");
  });
});

describe("formatSpoolStickersHtml", () => {
  test("renders compact per-spool sticker cards for multiple spools with location and weight", () => {
    const state = emptyOrganizeState();
    const cards = organizeCards(
      [
        spool("101", {
          vendor: "Prusament",
          material: "PETG",
          name: "Signal White",
          colors: ["FFFFFF"],
          location: "Rack A - Tier 1, Slot 2",
          remainingWeight: 742,
        }),
        spool("102", {
          vendor: "PolyLite",
          material: "PLA",
          name: "Charcoal",
          colors: ["222222"],
          location: null,
          remainingWeight: null,
        }),
      ],
      state,
    );
    const html = formatSpoolStickersHtml(cards);

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("@media print");
    expect(html).toContain('<article class="sticker-card">');
    expect(html).toContain("2 spools");
    expect(html).toContain("background:#FFFFFF");
    expect(html).toContain("#FFFFFF");
    expect(html).toContain("Prusament · PETG");
    expect(html).toContain("Signal White");
    expect(html).toContain("Rack A - Tier 1, Slot 2");
    expect(html).toContain("742 g");
    expect(html).toContain("#101");

    expect(html).toContain("background:#222222");
    expect(html).toContain("PolyLite · PLA");
    expect(html).toContain("Charcoal");
    expect(html).toContain("No location");
    expect(html).toContain("#102");
  });

  test("renders multi-color gradient swatch and multiple hex codes", () => {
    const cards = organizeCards(
      [
        spool("201", {
          name: "Rainbow Silk",
          colors: ["FF0000", "00FF00", "0000FF"],
          location: "Bin 2",
          remainingWeight: 500.5,
        }),
      ],
      emptyOrganizeState(),
    );
    const html = formatSpoolStickersHtml(cards);

    expect(html).toContain("linear-gradient(135deg, #FF0000, #00FF00, #0000FF)");
    expect(html).toContain("#FF0000, #00FF00, #0000FF");
    expect(html).toContain("500.5 g");
    expect(html).toContain("1 spool");
  });

  test("escapes HTML special characters in all sticker fields", () => {
    const cards = organizeCards(
      [
        spool('3<0>"1&', {
          vendor: "Brand & <Co>",
          material: 'PLA "Pro"',
          name: "<script>alert(1)</script>",
          location: 'Rack <1> & "A"',
        }),
      ],
      emptyOrganizeState(),
    );
    const html = formatSpoolStickersHtml(cards);

    expect(html).toContain("Brand &amp; &lt;Co&gt; · PLA &quot;Pro&quot;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Rack &lt;1&gt; &amp; &quot;A&quot;");
    expect(html).toContain("#3&lt;0&gt;&quot;1&amp;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  test("renders deterministic scannable SVG barcode and visible code text for #sourceId", () => {
    const cards = organizeCards(
      [
        spool("42", { location: "Rack B - Tier 2, Slot 1" }),
        spool("99", { location: "Rack B - Tier 2, Slot 2" }),
      ],
      emptyOrganizeState(),
    );
    const html = formatSpoolStickersHtml(cards);

    expect(html).toContain('<svg class="barcode"');
    expect(html).toContain('aria-label="Barcode for #42"');
    expect(html).toContain('<span class="code-text">#42</span>');
    expect(html).toContain('aria-label="Barcode for #99"');
    expect(html).toContain('<span class="code-text">#99</span>');
    expect(formatSpoolStickersHtml(cards)).toBe(html);
  });

  test("handles empty cards gracefully", () => {
    const html = formatSpoolStickersHtml([]);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("0 spools");
    expect(html).toContain("No spools to print.");
  });
});
