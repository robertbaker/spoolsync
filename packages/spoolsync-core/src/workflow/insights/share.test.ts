import { describe, expect, test } from "bun:test";

import { pairKey } from "../../core/match";
import type { CommonSpool, LoadResult } from "../../core/model";
import { decodeShare, encodeShare, filamentShare, inventoryShare, MAX_SHARE_LENGTH } from "./share";

const spool = (patch: Partial<CommonSpool> = {}): CommonSpool => ({
  source: "spoolman",
  sourceId: "1",
  crossIds: {},
  vendor: "Acme",
  material: "PLA",
  name: "Naïve Orange",
  colors: ["ff8800"],
  diameter: 1.75,
  density: 1.24,
  nozzleTempMin: 200,
  nozzleTempMax: 220,
  bedTempMin: 60,
  bedTempMax: null,
  upc: "123456",
  initialWeight: 1000,
  remainingWeight: 900,
  emptySpoolWeight: null,
  location: "SECRET-SHELF",
  price: 20,
  purchasedOn: "2026-01-01",
  lotNr: "SECRET-LOT",
  finish: null,
  td: null,
  comment: "SECRET-NOTE",
  archived: false,
  raw: { secret: "SECRET-RAW" },
  ...patch,
});
const load = (spools: CommonSpool[]): LoadResult => ({
  source: "spoolman",
  spools,
  warnings: [],
  loadedAt: "2026-01-01T00:00:00Z",
});
const decisions = { confirmed: [], rejected: [] };
const options = { detailed: true, brands: true, date: "2026-12-11" };

describe("share data", () => {
  test("a filament card carries no private fields", () => {
    const card = filamentShare(spool());
    expect(JSON.stringify(card)).not.toContain("SECRET");
    expect(card.price).toBeNull();
    expect(card.colors).toEqual(["FF8800"]);
  });

  test("stats leave out archived spools and count fill levels", () => {
    const inventory = load([
      spool(),
      spool({ sourceId: "2", remainingWeight: 50 }),
      spool({ sourceId: "3", archived: true }),
    ]);
    const stats = inventoryShare([inventory], decisions, {
      ...options,
      formatSpend: (total) => `$${total}`,
      trend: [1000, 950],
    });
    expect(stats.spools).toBe(2);
    expect(stats.remaining).toBe(950);
    expect(stats.spend).toBe("$40");
    expect(stats.detail?.fill).toEqual([1, 0, 0, 0, 1]);
    expect(stats.detail?.trend).toEqual([1000, 950]);
    expect(JSON.stringify(stats)).not.toContain("SECRET");
  });

  test("stats include every distinct color in a linked spool's palette", () => {
    const first = spool({ colors: ["invalid"] });
    const second = spool({
      source: "bambuddy",
      sourceId: "b",
      colors: ["ff0000", "0000ff", "FF0000"],
    });
    const stats = inventoryShare(
      [load([first]), { ...load([second]), source: "bambuddy" }],
      { confirmed: [pairKey("spoolman:1", "bambuddy:b")], rejected: [] },
      options,
    );
    expect(stats.spools).toBe(1);
    expect(stats.colors).toBe(2);
    expect(stats.detail?.swatches).toEqual([
      { hex: "0000FF", spools: 1 },
      { hex: "FF0000", spools: 1 },
    ]);
  });

  test("clips names and labels without splitting a Unicode character", () => {
    const prefix = "x".repeat(59);
    const name = `${prefix}🧵 Blue`;
    const card = filamentShare(spool({ name }));
    expect(card.name).toBe(prefix);
    expect(decodeShare(encodeShare(card))).toEqual(card);
    const stats = inventoryShare([load([spool({ vendor: name })])], decisions, options);
    expect(stats.detail?.brands[0]?.label).toBe(prefix);
  });

  test("an over-used spool counts as empty, not as negative grams", () => {
    const stats = inventoryShare(
      [load([spool(), spool({ sourceId: "2", remainingWeight: -40 })])],
      decisions,
      options,
    );
    expect(stats.remaining).toBe(900);
    expect(stats.detail?.fill).toEqual([1, 0, 0, 0, 1]);
    expect(stats.detail?.materials[0]?.grams).toBe(900);
  });

  test("totals only, and brand names can be withheld", () => {
    const totals = inventoryShare([load([spool()])], decisions, { ...options, detailed: false });
    expect(totals.detail).toBeNull();
    const hidden = inventoryShare([load([spool()])], decisions, { ...options, brands: false });
    expect(JSON.stringify(hidden)).not.toContain("Acme");
    expect(hidden.spend).toBeNull();
  });

  test("links round-trip and reject anything else", () => {
    const card = filamentShare(spool(), "$20.00");
    const encoded = encodeShare(card);
    expect(encoded).toMatch(/^[\w-]+$/);
    expect(decodeShare(encoded)).toEqual(card);
    expect(decodeShare("not base64 %%")).toBeNull();
    expect(decodeShare(btoa('{"kind":"filament","colors":["<svg>"]}'))).toBeNull();
    expect(decodeShare("A".repeat(MAX_SHARE_LENGTH + 1))).toBeNull();
  });
});

describe("share running low", () => {
  test("a linked spool is low when any of its records is, as the reorder list decides", () => {
    // The first record has no full weight and plenty left; the second knows it is nearly empty.
    const first = spool({ sourceId: "a", initialWeight: null, remainingWeight: 600 });
    const second = spool({
      source: "bambuddy",
      sourceId: "b",
      initialWeight: 1000,
      remainingWeight: 100,
    });
    const share = inventoryShare(
      [load([first]), { ...load([second]), source: "bambuddy" }],
      {
        confirmed: [pairKey("spoolman:a", "bambuddy:b")],
        rejected: [],
      },
      options,
    );
    expect(share.spools).toBe(1);
    expect(share.runningLow).toBe(1);
  });
});
