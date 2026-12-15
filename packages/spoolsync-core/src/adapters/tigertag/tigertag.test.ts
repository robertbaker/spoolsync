import { describe, expect, test } from "bun:test";

import { exportTtag, loadTtag, type TigertagRaw } from ".";
import { buildPlan, changeParts, omitExcluded } from "../../core/compare";
import { matchSpools } from "../../core/match";
import { makeSpool } from "../../core/testing";
import { applyToTigertagCloud } from "./cloud-workflow";
import { brandId, materialId } from "./reference";

const text = await Bun.file(new URL("./fixtures/studio.ttag", import.meta.url)).text();

test("TigerTag comment limits preserve complete Unicode characters", () => {
  const group = matchSpools([makeSpool("spoolman", "1", { comment: "x" + "🧵".repeat(500) })])
    .groups[0]!;
  const creates = buildPlan(
    [group],
    new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]),
  ).get("tigertag")!;
  const output = exportTtag(loadTtag("{}"), creates);
  expect(loadTtag(output.json).spools[0]!.comment).toBe("x" + "🧵".repeat(499));
});

describe("planning TigerTag enrichment", () => {
  function pair(message: string, existingTags = ["PETG"]) {
    const loaded = loadTtag(
      JSON.stringify([
        {
          uid: "TigerData_synthetic",
          id_type: 142,
          id_brand: 46392,
          id_material: 38256,
          name: "Spring Leaf",
          measure: 1000,
          weight_available: 1000,
          spoolmanId: 408,
          message,
          tags: existingTags,
        },
      ]),
    );
    const tiger = loaded.spools[0]!;
    const spoolman = makeSpool("spoolman", "408", {
      ...tiger,
      source: "spoolman",
      sourceId: "408",
      crossIds: { spoolmanId: 408, tigertagUid: tiger.sourceId },
      raw: {},
    });
    return { loaded, tiger, spoolman };
  }

  test("keeps unresolved and excluded notes and honors explicit clears", () => {
    const { loaded, tiger, spoolman } = pair("Original note");
    const { groups } = matchSpools([
      { ...tiger, price: 12 },
      { ...spoolman, comment: "Source note", price: 12 },
    ]);
    const unresolved = buildPlan(groups, new Map());
    expect(unresolved.get("tigertag")![0]).toMatchObject({
      changes: [{ field: "comment", from: "Original note", to: "Original note | Price: $12.00" }],
    });

    const groupId = groups[0]!.id;
    const plan = buildPlan(
      groups,
      new Map([
        [groupId, { values: { comment: "Source note", remainingWeight: 500 }, createIn: [] }],
      ]),
    );
    const note = changeParts(plan.get("tigertag")![0]!).find(({ field }) => field === "comment")!;
    const selected = omitExcluded(plan, new Set([note.key]));
    expect(JSON.parse(exportTtag(loaded, selected.get("tigertag")!).json).records[0]).toMatchObject(
      {
        message: "Original note",
        weight_available: 500,
      },
    );

    const cleared = buildPlan(
      groups,
      new Map([[groupId, { values: { comment: null }, createIn: [] }]]),
    );
    const clearFile = JSON.parse(exportTtag(loaded, cleared.get("tigertag")!).json);
    expect(clearFile.records[0]).not.toHaveProperty("message");
  });

  test("omits metadata that cannot fit in a full note without repeatedly planning a write", () => {
    const { tiger, spoolman } = pair("🧵".repeat(500));
    const { groups } = matchSpools([
      { ...tiger, price: 12 },
      { ...spoolman, price: 12 },
    ]);
    expect(buildPlan(groups, new Map()).has("tigertag")).toBe(false);
  });

  test("keeps selectable tag-only updates and writes selected enrichment to the cloud", async () => {
    const { tiger, spoolman } = pair("Original note");
    const { groups } = matchSpools([
      tiger,
      {
        ...spoolman,
        raw: { tags: ["favorite"] },
      },
    ]);
    const plan = buildPlan(groups, new Map());
    const parts = changeParts(plan.get("tigertag")![0]!);
    expect(parts).toHaveLength(1);
    const { key, kind } = parts[0]!;
    expect(kind).toBe("tags");
    const selected = omitExcluded(plan, new Set(["unrelated field"]));
    expect(selected.get("tigertag")).toHaveLength(1);
    expect(omitExcluded(plan, new Set([key])).get("tigertag")).toEqual([]);

    const writes: Array<{ id: string; fields: Record<string, unknown> }> = [];
    const cloud = {
      async writeDocument(id: string, fields: Record<string, unknown>) {
        writes.push({ id, fields });
      },
    };
    expect(await applyToTigertagCloud(cloud, selected.get("tigertag")!)).toMatchObject([
      { ok: true },
    ]);
    expect(writes).toMatchObject([
      { id: "TigerData_synthetic", fields: { tags: ["PETG", "favorite"] } },
    ]);

    const priced = matchSpools([
      { ...tiger, price: 12 },
      { ...spoolman, price: 12 },
    ]);
    const pricePlan = buildPlan(priced.groups, new Map());
    expect(await applyToTigertagCloud(cloud, pricePlan.get("tigertag")!)).toMatchObject([
      { ok: true },
    ]);
    expect(writes[1]?.fields).toHaveProperty("message", "Original note | Price: $12.00");
  });
});

test("TigerTag does not report truncation for Unicode notes within the character limit", () => {
  const group = matchSpools([makeSpool("spoolman", "1", { comment: "🧵".repeat(300) })]).groups[0]!;
  const creates = buildPlan(
    [group],
    new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]),
  ).get("tigertag")!;
  const output = exportTtag(loadTtag("{}"), creates);
  expect(output.warnings).toEqual([]);
  expect(loadTtag(output.json).spools[0]!.comment).toBe("🧵".repeat(300));
});

test("TigerTag distinguishes an unknown brand from the literal brand name Generic", () => {
  for (const vendor of [null, "Generic"]) {
    const group = matchSpools([makeSpool("spoolman", "1", { vendor })]).groups[0]!;
    const creates = buildPlan(
      [group],
      new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]),
    ).get("tigertag")!;
    const output = exportTtag(loadTtag("{}"), creates);
    expect(loadTtag(output.json).spools[0]!.vendor).toBe(vendor);
  }
});

describe("reference lookups", () => {
  test("match brands and materials loosely", () => {
    expect(brandId("Anycubic")).toBe(15962);
    expect(brandId("Unheard Of")).toBe(65535);
    expect(materialId("PLA-Silk")).toBe(10602);
    expect(materialId("PLA")).toBe(38219);
    expect(materialId("PLA+ Silk")).toBe(8345);
    expect(materialId("PLA+")).toBe(46591);
  });
});

describe("loadTtag", () => {
  test("pairs twins, resolves reference ids, skips non-filament and deleted records", () => {
    const result = loadTtag(text);
    expect(result.spools).toHaveLength(2);
    expect(result.warnings).toEqual([
      "Record TigerData_resin is not a filament (type 173); skipped.",
    ]);
    const [twin, chipless] = result.spools.sort((a, b) => a.sourceId.localeCompare(b.sourceId));
    expect(twin).toMatchObject({
      sourceId: "04A1B2C3D4E5F6",
      crossIds: { tigertagUid: "04A1B2C3D4E5F6" },
      vendor: "Anycubic",
      material: "PLA",
      name: "Black",
      colors: ["000000"],
      diameter: 1.75,
      nozzleTempMin: 190,
      nozzleTempMax: 230,
      bedTempMin: 50,
      upc: "6971234567890",
      initialWeight: 1000,
      remainingWeight: 870,
      emptySpoolWeight: 140,
    });
    expect((twin!.raw as TigertagRaw).records).toHaveLength(2);
    expect(chipless).toMatchObject({
      crossIds: { tigertagUid: "TigerData_abc123", spoolmanId: 52 },
      vendor: "Mika 3D",
      colors: ["FF9753", "000001"],
      nozzleTempMin: null,
      initialWeight: 250,
    });
  });

  test("warns when Studio would import as copies", () => {
    const file = JSON.parse(text);
    delete file.exportedBy;
    expect(loadTtag(JSON.stringify(file)).warnings.some((w) => w.includes("new copies"))).toBe(
      true,
    );
  });

  test("rejects other files", () => {
    expect(() => loadTtag('{"format":"other"}')).toThrow(/not a TigerTag/);
    expect(() =>
      loadTtag('{"format":"tigertag","kind":"ttag","version":2,"records":[{"uid":"x"}]}'),
    ).toThrow();
  });
});

describe("exportTtag", () => {
  test("writes changed twins whole, new chipless records, and keeps exportedBy and backups", () => {
    const loaded = loadTtag(text);
    const twin = loaded.spools.find((s) => s.sourceId === "04A1B2C3D4E5F6")!;
    const spoolman = makeSpool("spoolman", "51", {
      crossIds: { spoolmanId: 51, tigertagUid: "04A1B2C3D4E5F6" },
      vendor: "Anycubic",
      material: "PLA",
      name: "Black",
      colors: ["000000"],
      remainingWeight: 800,
    });
    const extra = makeSpool("spoolman", "77", {
      crossIds: { spoolmanId: 77 },
      vendor: "Prusament",
      material: "PETG",
      name: "Galaxy Black Silk",
      finish: "Silk",
      colors: ["1A1A1A", "FFFFFF"],
      initialWeight: 1000,
      remainingWeight: null,
    });
    const { groups } = matchSpools([...loaded.spools, spoolman, extra]);
    const linked = groups.find((g) => g.members.tigertag === twin)!;
    const single = groups.find((g) => g.members.spoolman === extra)!;
    const plan = buildPlan(
      groups,
      new Map([
        [linked.id, { values: { remainingWeight: 800, comment: "Opened" }, createIn: [] }],
        [single.id, { values: {}, createIn: ["tigertag"] }],
      ]),
    );
    const result = exportTtag(loaded, plan.get("tigertag")!);
    expect(result).toMatchObject({ updated: 1, created: 1, records: 3, restoresInPlace: true });

    const file = JSON.parse(result.json);
    expect(file).toMatchObject({
      format: "tigertag",
      kind: "ttag",
      version: 1,
      exportedBy: "acct_123",
    });
    expect(file.rfidBackups).toEqual({ "04A1B2C3D4E5F6": { pages: "deadbeef" } });
    const [a, b, added] = file.records;
    for (const record of [a, b]) {
      expect(record).toMatchObject({
        weight_available: 800,
        message: "Opened",
        spoolmanId: 51,
        id_tigertag: 3155151767,
      });
    }
    expect(added.uid).toMatch(/^TigerData_[0-9a-f]{32}$/);
    expect(added).toMatchObject({
      id_type: 142,
      id_brand: 46392,
      id_material: 38256,
      id_aspect1: 92,
      id_unit: 21,
      measure: 1000,
      weight_available: 1000,
      color_r: 0x1a,
      color_r2: 255,
      data1: 56,
      id_product: 0xffffffff,
      spoolmanId: 77,
    });
    expect(added.id_tigertag).toBeUndefined();

    // The file reads back with the same values.
    const reread = loadTtag(result.json).spools.find((s) => s.sourceId === added.uid);
    expect(reread).toMatchObject({
      vendor: "Prusament",
      colors: ["1A1A1A", "FFFFFF"],
      crossIds: { spoolmanId: 77 },
    });
  });
});

test("loadTtag accepts a bare JSON list of records", () => {
  const records = JSON.parse(text).records;
  const result = loadTtag(JSON.stringify(records));
  expect(result.spools).toHaveLength(2);
  expect(result.warnings.some((w) => w.includes("new copies"))).toBe(true);
});

test("reads Studio Settings exports, including an empty account", async () => {
  const actual = await Bun.file(new URL("./fixtures/studio-settings.json", import.meta.url)).text();
  expect(loadTtag(actual).spools[0]).toMatchObject({
    sourceId: "TigerData_2816981665",
    vendor: "Polymaker",
    material: "PLA",
    name: "Purple",
    initialWeight: 1000,
    remainingWeight: 1000,
  });
  expect(loadTtag("{}")).toMatchObject({ spools: [], warnings: [] });
  expect(loadTtag('{"format":"tigertag","kind":"ttag","version":1,"records":[]}').spools).toEqual(
    [],
  );
});

test("pairs a one-way twin regardless of uid ordering", () => {
  const loaded = loadTtag(
    JSON.stringify([
      { uid: "A", id_type: 142 },
      { uid: "B", id_type: 142, twin_tag_uid: "A" },
    ]),
  );
  expect(loaded.spools).toHaveLength(1);
  expect((loaded.spools[0]!.raw as TigertagRaw).records).toHaveLength(2);
});

test("replacing or clearing a barcode removes stale aliases; black secondary colours survive", () => {
  const loaded = loadTtag(text);
  const spool = loaded.spools[0]!;
  const change = {
    kind: "update" as const,
    source: "tigertag" as const,
    groupId: "test",
    spool,
    changes: [{ field: "upc" as const, from: spool.upc, to: "new-sku" }],
    links: {},
  };
  expect(loadTtag(exportTtag(loaded, [change]).json).spools[0]?.upc).toBe("new-sku");
  const output = exportTtag(loaded, [
    {
      ...change,
      changes: [
        { field: "upc", from: spool.upc, to: null },
        { field: "colors", from: spool.colors, to: ["FF0000", "000000"] },
      ],
    },
  ]);
  expect(loadTtag(output.json).spools[0]).toMatchObject({
    upc: null,
    colors: ["FF0000", "000000"],
  });
});

describe("BOM and chip weights", () => {
  test("a file with a UTF-8 byte order mark loads like one without", () => {
    expect(loadTtag(`﻿${text}`).spools).toHaveLength(loadTtag(text).spools.length);
  });

  test("remaining weight is written in whole grams, and unknown means the full spool", () => {
    const loaded = loadTtag(text);
    const twin = loaded.spools.find((s) => s.sourceId === "04A1B2C3D4E5F6")!;
    const spoolman = makeSpool("spoolman", "51", {
      crossIds: { spoolmanId: 51, tigertagUid: "04A1B2C3D4E5F6" },
      vendor: "Anycubic",
      material: "PLA",
      name: "Black",
      colors: ["000000"],
      remainingWeight: 800.6,
    });
    const { groups } = matchSpools([...loaded.spools, spoolman]);
    const linked = groups.find((g) => g.members.tigertag === twin)!;
    const plan = buildPlan(
      groups,
      new Map([[linked.id, { values: { remainingWeight: 800.6 }, createIn: [] }]]),
    );
    const file = JSON.parse(exportTtag(loaded, plan.get("tigertag")!).json);
    const written = file.records.map((r: { weight_available?: number }) => r.weight_available);
    expect(written).toContain(801);
  });

  test("created records include location, price, purchase link, and tags from source metadata", () => {
    const spool = makeSpool("spoolman", "408", {
      crossIds: { spoolmanId: 408 },
      material: "PLA",
      initialWeight: 250,
      remainingWeight: 0,
      location: "Drybox - Hygrometer 6-Pack - Box 2",
      price: 18.69,
      raw: {
        tags: ["favorite"],
        extra: { spoolstock_purchase_source: '"https://example.com/filament"' },
      },
    });
    const group = matchSpools([spool]).groups[0]!;
    const plan = buildPlan([group], new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]));
    const file = JSON.parse(exportTtag(loadTtag("{}"), plan.get("tigertag")!).json);
    const created = file.records[0];
    expect(created.message).toBe(
      "Location: Drybox - Hygrometer 6-Pack - Box 2 | Price: $18.69 | Buy: https://example.com/filament | Spoolman #408",
    );
    expect(created.tags).toEqual([
      "favorite",
      "PLA",
      "Drybox - Hygrometer 6-Pack",
      "250g",
      "empty",
    ]);
  });

  test("price is read from a record and planned, written, and created like any other field", () => {
    const loaded = loadTtag(
      JSON.stringify([
        {
          uid: "TigerData_priced",
          id_type: 142,
          id_brand: 46392,
          id_material: 38256,
          name: "Spring Leaf",
          measure: 1000,
          weight_available: 1000,
          spoolmanId: 408,
          price: 18.5,
        },
      ]),
    );
    expect(loaded.spools[0]!.price).toBe(18.5);

    const tiger = loaded.spools[0]!;
    const spoolman = makeSpool("spoolman", "408", {
      ...tiger,
      source: "spoolman",
      sourceId: "408",
      crossIds: { spoolmanId: 408, tigertagUid: tiger.sourceId },
      price: 21,
      raw: {},
    });
    // The two services disagree, so the chosen value is what gets written.
    const [conflict] = matchSpools([tiger, spoolman]).groups;
    const plan = buildPlan(
      [conflict!],
      new Map([[conflict!.id, { values: { price: 21 }, createIn: [] }]]),
    );
    const update = plan.get("tigertag")![0]!;
    expect(update.kind === "update" && update.changes.map((c) => c.field)).toContain("price");
    const file = JSON.parse(exportTtag(loaded, plan.get("tigertag")!).json);
    expect(file.records[0].price).toBe(21);

    const group = matchSpools([makeSpool("spoolman", "9", { price: 7.25 })]).groups[0]!;
    const creates = buildPlan(
      [group],
      new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]),
    ).get("tigertag")!;
    expect(JSON.parse(exportTtag(loadTtag("{}"), creates).json).records[0].price).toBe(7.25);
  });

  test("created records carry the drying settings and picture of the source filament", () => {
    const create = (raw: unknown) => {
      const spool = makeSpool("spoolman", "9", { crossIds: { spoolmanId: 9 }, raw });
      const group = matchSpools([spool]).groups[0]!;
      const plan = buildPlan(
        [group],
        new Map([[group.id, { values: {}, createIn: ["tigertag"] }]]),
      );
      return JSON.parse(exportTtag(loadTtag("{}"), plan.get("tigertag")!).json).records[0];
    };

    const created = create({
      filament: {
        extra: {
          drying_temp: "55",
          drying_time: '"6"',
          image_url: '"https://cdn.example.com/pla.png"',
        },
      },
    });
    expect(created).toMatchObject({
      data4: 55,
      data5: 6,
      url_img: "https://cdn.example.com/pla.png",
    });

    // Unusable values leave the defaults: no drying settings, and no picture for a non-web URL.
    const plain = create({
      filament: {
        extra: { drying_temp: "hot", drying_time: "0", image_url: "javascript:alert(1)" },
      },
    });
    expect(plain).toMatchObject({ data4: 0, data5: 0 });
    expect(plain).not.toHaveProperty("url_img");
  });

  test("updated records enrich message and tags in place while preserving uid and exportedBy", () => {
    const loaded = loadTtag(
      JSON.stringify({
        format: "tigertag",
        kind: "ttag",
        version: 1,
        exportedBy: "HheEXUmniyeXRWrsERSpX0VTG9j1",
        records: [
          {
            uid: "TigerData_existing123",
            id_type: 142,
            id_brand: 46392,
            id_material: 38256,
            name: "Spring Leaf",
            measure: 1000,
            weight_available: 1000,
            spoolmanId: 408,
            tags: ["existing-tag"],
          },
        ],
      }),
    );
    const existing = loaded.spools[0]!;
    const spoolman = makeSpool("spoolman", "408", {
      crossIds: { spoolmanId: 408, tigertagUid: "TigerData_existing123" },
      vendor: existing.vendor,
      material: existing.material,
      name: existing.name,
      colors: existing.colors,
      initialWeight: existing.initialWeight,
      remainingWeight: existing.remainingWeight,
      location: "Drybox - Hygrometer 6-Pack - Box 2",
      price: 18.69,
      raw: {
        tags: ["favorite"],
        extra: { spoolstock_purchase_source: '"https://example.com/filament"' },
      },
    });
    const { groups } = matchSpools([existing, spoolman]);
    const plan = buildPlan(groups, new Map());
    const result = exportTtag(loaded, plan.get("tigertag")!);
    expect(result).toMatchObject({ updated: 1, created: 0, restoresInPlace: true });

    const file = JSON.parse(result.json);
    expect(file.exportedBy).toBe("HheEXUmniyeXRWrsERSpX0VTG9j1");
    expect(file.records[0]).toMatchObject({
      uid: "TigerData_existing123",
      spoolmanId: 408,
      message:
        "Location: Drybox - Hygrometer 6-Pack - Box 2 | Price: $18.69 | Buy: https://example.com/filament | Spoolman #408",
      tags: ["existing-tag", "favorite", "PETG", "Drybox - Hygrometer 6-Pack"],
    });

    // Re-importing the exported .ttag and comparing again is idempotent (no duplicate notes or spurious updates).
    const reloaded = loadTtag(result.json);
    const secondGroups = matchSpools([reloaded.spools[0]!, spoolman]).groups;
    const secondPlan = buildPlan(secondGroups, new Map());
    expect(secondPlan.get("tigertag")).toBeUndefined();
  });
});
