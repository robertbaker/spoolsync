import { expect, test } from "bun:test";

import { exportInventory } from "../../workflow/export/export-inventory";
import { detectInventorySources } from "../../workflow/sources/detect";
import { loadInventoryFile } from "../../workflow/sources/load";
import { loadFilamentDbApp } from "./api";
import { FilamentDbAppClient, normalizeFilamentDbAppUrl } from "./client";

const snapshot = {
  version: 8,
  collections: {
    locations: [
      { _id: "loc1", name: "Drybox A" },
      { _id: "loc2", name: "Gone", _deletedAt: "2026-01-01T00:00:00Z" },
    ],
    filaments: [
      {
        _id: "f1",
        name: "Prusament PLA",
        vendor: "Prusament",
        type: "PLA",
        color: "#112233",
        density: 1.24,
        diameter: 1.75,
        spoolWeight: 200,
        netFilamentWeight: 1000,
        temperatures: { nozzle: 215, nozzleRangeMin: 205, nozzleRangeMax: 225, bed: 60 },
        spools: [],
      },
      {
        _id: "f2",
        name: "Prusament PLA — Red",
        colorName: "Red",
        vendor: "",
        type: "",
        color: "#ff0000",
        parentId: "f1",
        spools: [
          {
            _id: "s1",
            instanceId: "abc123",
            totalWeight: 700,
            lotNumber: "L7",
            purchaseDate: "2025-03-04T00:00:00.000Z",
            locationId: "loc1",
            retired: false,
          },
          { _id: "s2", totalWeight: 100, retired: true },
          { label: "no id" },
        ],
      },
      {
        _id: "f3",
        name: "Trashed",
        vendor: "X",
        type: "PLA",
        _deletedAt: "2026-01-01",
        spools: [{ _id: "s9" }],
      },
    ],
  },
};

test("loads spools from a snapshot, resolving variants, tare and locations", async () => {
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(snapshot));
  expect(loaded.spools.map((s) => s.sourceId)).toEqual(["s1", "s2"]);
  const [first, second] = loaded.spools;
  expect(first).toMatchObject({
    vendor: "Prusament",
    material: "PLA",
    name: "Red",
    colors: ["FF0000"],
    density: 1.24,
    nozzleTempMin: 205,
    nozzleTempMax: 225,
    bedTempMin: 60,
    initialWeight: 1000,
    emptySpoolWeight: 200,
    remainingWeight: 500,
    location: "Drybox A",
    purchasedOn: "2025-03-04",
    lotNr: "L7",
    archived: false,
    crossIds: { filamentDbAppId: "s1" },
  });
  expect(second).toMatchObject({ remainingWeight: 0, archived: true, location: null });
  expect(loaded.warnings).toEqual(["1 spool has no id and was skipped."]);
});

test("detects a snapshot and a filament list", async () => {
  const json = `\uFEFF  \n${JSON.stringify(snapshot)}`;
  expect(await detectInventorySources("snap.json", json)).toEqual([
    { source: "filamentDbApp", spoolCount: 2 },
  ]);
  const list = JSON.stringify(snapshot.collections.filaments);
  expect((await detectInventorySources("list.json", list)).map((m) => m.source)).toEqual([
    "filamentDbApp",
  ]);
});

test("locationIds skips soft-deleted locations and normalizes ObjectId _id objects", async () => {
  const fetchImpl = async () =>
    Response.json([
      { _id: { $oid: "loc1" }, name: "Drybox A" },
      { _id: "loc2", name: "Deleted Box", _deletedAt: "2026-01-01T00:00:00Z" },
    ]);
  const client = new FilamentDbAppClient({ baseUrl: "http://x", fetchImpl });
  expect(await client.locationIds()).toEqual(new Map([["drybox a", "loc1"]]));
});

test("rejects files that are not Filament DB exports", async () => {
  await expect(loadInventoryFile("filamentDbApp", "{}")).rejects.toThrow(/Filament DB export/);
  await expect(loadInventoryFile("filamentDbApp", "nope")).rejects.toThrow(/spool export/);
  await expect(loadInventoryFile("filamentDbApp", "[nope")).rejects.toThrow(/valid JSON/);
});

test("reads the snapshot over the API with an optional bearer key", async () => {
  let seen: { url: string; auth: string | null } | undefined;
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    seen = {
      url: String(input),
      auth: new Headers(init?.headers).get("authorization"),
    };
    return Response.json(snapshot);
  };
  const loaded = await loadFilamentDbApp({
    baseUrl: "192.168.1.5:3456/api",
    token: " key ",
    fetchImpl,
  });
  expect(seen).toEqual({ url: "http://192.168.1.5:3456/api/snapshot", auth: "Bearer key" });
  expect(loaded).toMatchObject({ origin: "api", connectionId: "http://192.168.1.5:3456" });
  expect(loaded.spools).toHaveLength(2);
});

test("explains refused and unreachable servers", async () => {
  const refuse = (status: number) => async () => new Response("", { status });
  await expect(
    new FilamentDbAppClient({ baseUrl: "http://x", fetchImpl: refuse(401) }).snapshot(),
  ).rejects.toThrow(/API key/);
  await expect(
    new FilamentDbAppClient({
      baseUrl: "http://x",
      fetchImpl: async () => {
        throw new Error("down");
      },
    }).snapshot(),
  ).rejects.toThrow(/Could not reach Filament DB/);
  expect(() => normalizeFilamentDbAppUrl("http://u:p@x")).toThrow(/credentials/);
});

import type { PlannedChange } from "../../core/compare";
import { applyToFilamentDbApp } from "./apply";
import { exportFilamentDbApp } from "./export";
import { exportFilamentDbAppCsv } from "./export-csv";

async function planUpdate(
  fields: Array<[string, unknown, unknown]>,
): Promise<{ loaded: Awaited<ReturnType<typeof loadInventoryFile>>; change: PlannedChange }> {
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(snapshot));
  const spool = loaded.spools.find((s) => s.sourceId === "s1")!;
  const change = {
    kind: "update",
    source: "filamentDbApp",
    groupId: "g1",
    spool,
    links: {},
    changes: fields.map(([field, from, to]) => ({ field, from, to })),
  } as unknown as PlannedChange;
  return { loaded, change };
}

test("API writes send only spool fields and resolve locations by name", async () => {
  const { change } = await planUpdate([
    ["remainingWeight", 500, 420],
    ["location", "Drybox A", "shelf b"],
    ["archived", false, true],
    ["purchasedOn", "2025-03-04", null],
  ]);
  const sent: unknown[] = [];
  const log = await applyToFilamentDbApp(
    {
      snapshot: async () => snapshot,
      updateFilament: async () => {},
      createSpool: async () => {},
      locationIds: async () => new Map([["shelf b", "loc9"]]),
      updateSpool: async (filamentId, spoolId, patch) => {
        sent.push([filamentId, spoolId, patch]);
      },
    },
    [change],
  );
  expect(log).toEqual([expect.objectContaining({ ok: true })]);
  expect(sent).toEqual([
    ["f2", "s1", { remainingWeight: 420, locationId: "loc9", retired: true, purchaseDate: null }],
  ]);
});

test("a new empty-spool weight leaves the spool's remaining weight where it was", async () => {
  const { change } = await planUpdate([["emptySpoolWeight", 200, 250]]);
  const sent: unknown[] = [];
  const log = await applyToFilamentDbApp(
    {
      snapshot: async () => snapshot,
      createSpool: async () => {},
      locationIds: async () => new Map(),
      updateFilament: async (_id, patch) => {
        sent.push(["filament", patch]);
      },
      updateSpool: async (_filamentId, _spoolId, patch) => {
        sent.push(["spool", patch]);
      },
    },
    [change],
  );
  expect(log).toEqual([expect.objectContaining({ ok: true })]);
  const { remainingWeight } = (change as Extract<PlannedChange, { kind: "update" }>).spool;
  expect(remainingWeight).not.toBeNull();
  expect(sent).toEqual([
    ["filament", { spoolWeight: 250 }],
    ["spool", { remainingWeight }],
  ]);
});

function createChange(values: Record<string, unknown>): PlannedChange {
  return {
    kind: "create",
    source: "filamentDbApp",
    groupId: `g-${String(values["name"] ?? "")}${String(values["vendor"] ?? "")}`,
    links: {},
    groupIds: {},
    values: {
      vendor: "Prusament",
      material: "PLA",
      name: "Red",
      colors: ["FF0000"],
      initialWeight: 1000,
      remainingWeight: 800,
      emptySpoolWeight: null,
      location: "drybox a",
      purchasedOn: "2026-01-02",
      archived: false,
      ...values,
    },
  } as unknown as PlannedChange;
}

test("API writes fail one change for an unknown location", async () => {
  const { change } = await planUpdate([["location", "Drybox A", "Nowhere"]]);
  const sent: unknown[] = [];
  const log = await applyToFilamentDbApp(
    {
      snapshot: async () => snapshot,
      updateFilament: async () => {},
      locationIds: async () => new Map(),
      updateSpool: async (...args) => {
        sent.push(args);
      },
      createSpool: async () => {},
    },
    [change],
  );
  expect(log.map((entry) => entry.ok)).toEqual([false]);
  expect(log[0]!.message).toContain('Location "Nowhere" does not exist');
  expect(sent).toEqual([]);
});

test("a new spool goes on the one matching variant, never a template", async () => {
  const created: unknown[] = [];
  const client = {
    snapshot: async () => snapshot,
    updateFilament: async () => {},
    locationIds: async () => new Map([["drybox a", "loc1"]]),
    updateSpool: async () => {},
    createSpool: async (id: string, body: object) => {
      created.push([id, body]);
    },
  };
  const log = await applyToFilamentDbApp(client, [
    createChange({}),
    createChange({ name: "Prusament PLA", colors: ["112233"] }),
    createChange({ vendor: "Nobody" }),
  ]);
  expect(log.map((entry) => entry.ok)).toEqual([true, false, false]);
  expect(created).toEqual([
    ["f2", { totalWeight: 1000, purchaseDate: "2026-01-02", locationId: "loc1" }],
  ]);
  expect(log[1]!.message).toContain("No filament in Filament DB matches");
});

test("file export changes the spool in place and keeps the rest of the snapshot", async () => {
  const { loaded, change } = await planUpdate([
    ["remainingWeight", 500, 420],
    ["location", "Drybox A", "Missing"],
    ["archived", false, true],
  ]);
  const result = exportFilamentDbApp(loaded as never, [change]);
  const out = JSON.parse(result.json) as typeof snapshot;
  const spool = out.collections.filaments[1]!.spools![0] as Record<string, unknown>;
  expect(spool).toMatchObject({ totalWeight: 620, retired: true, locationId: "loc1" });
  // The trashed filament and locations survive the round trip.
  expect(out.collections.filaments).toHaveLength(3);
  expect(out.collections.locations).toHaveLength(2);
  expect(result).toMatchObject({ updated: 1, created: 0 });
  expect(result.warnings.join(" ")).toContain('Location "Missing" does not exist');
});

test("file export adds a new spool to the matching filament in the snapshot", async () => {
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(snapshot));
  const result = exportFilamentDbApp(loaded as never, [createChange({})], {
    now: () => Date.UTC(2026, 0, 3),
    randomUUID: () => "0123456789abcdef0123456789abcdef",
  });
  const out = JSON.parse(result.json) as typeof snapshot;
  const added = out.collections.filaments[1]!.spools!.at(-1) as Record<string, unknown>;
  expect(added).toMatchObject({
    _id: "0123456789abcdef01234567",
    instanceId: "6789abcdef",
    totalWeight: 1000,
    locationId: "loc1",
    purchaseDate: "2026-01-02",
    retired: false,
  });
  expect(result).toMatchObject({ created: 1, updated: 0 });
  const reloaded = await loadInventoryFile("filamentDbApp", result.json);
  expect(reloaded.spools.map((s) => s.sourceId)).toContain("0123456789abcdef01234567");
});

const spoolCsv = [
  "filament,vendor,label,totalWeight,lotNumber,purchaseDate,openedDate,location,type,color,spoolWeight,netFilamentWeight,retired,instanceId,filamentId,spoolId,legacyRoll",
  "Prusament PLA Red,Prusament,,700,L7,2025-03-04,,Drybox A,PLA,#ff0000,200,1000,false,abc123,f2,s1,false",
  "Old Roll,Acme,,500,,,,,PETG,#00ff00,,,false,zzz999,f9,,true",
].join("\n");

test("reads the spool CSV export, keying a legacy roll by its filament", async () => {
  const loaded = await loadInventoryFile("filamentDbApp", spoolCsv);
  expect(loaded.spools.map((s) => s.sourceId)).toEqual(["s1", "legacy:f9"]);
  expect(loaded.spools[0]).toMatchObject({
    vendor: "Prusament",
    material: "PLA",
    name: "Prusament PLA Red",
    colors: ["FF0000"],
    remainingWeight: 500,
    emptySpoolWeight: 200,
    initialWeight: 1000,
    location: "Drybox A",
    purchasedOn: "2025-03-04",
    lotNr: "L7",
  });
  expect(loaded.spools[1]).toMatchObject({ remainingWeight: 500, vendor: "Acme" });
  expect((await detectInventorySources("spools.csv", spoolCsv)).map((m) => m.source)).toEqual([
    "filamentDbApp",
  ]);
  await expect(loadInventoryFile("filamentDbApp", "a,b\n1,2")).rejects.toThrow(/spool export/);
});

test("a CSV-loaded inventory is written back as an import CSV of the changed spools", async () => {
  const loaded = await loadInventoryFile("filamentDbApp", spoolCsv);
  const mk = (id: string, fields: Array<[string, unknown, unknown]>) =>
    ({
      kind: "update",
      source: "filamentDbApp",
      groupId: `g-${id}`,
      spool: loaded.spools.find((s) => s.sourceId === id)!,
      links: {},
      changes: fields.map(([field, from, to]) => ({ field, from, to })),
    }) as unknown as PlannedChange;
  const exported = await exportInventory("filamentDbApp", loaded, [
    mk("s1", [
      ["remainingWeight", 500, 450],
      ["location", "Drybox A", "Shelf"],
      ["comment", null, "Roll 2"],
      ["vendor", "Prusament", "Acme"],
      ["archived", false, true],
    ]),
    mk("legacy:f9", [["remainingWeight", 500, 300]]),
  ]);
  expect(exported.mediaType).toBe("text/csv");
  const rows = (await import("../../file-formats/tabular")).parseRows(exported.text);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    spoolid: "s1",
    totalweight: "650",
    location: "Shelf",
    label: "Roll 2",
    lotnumber: "L7",
    filament: "Prusament PLA Red",
  });
  expect(exported).toMatchObject({ updated: 1, created: 0 });
  expect(exported.warnings.join(" ")).toMatch(/filament fields/);
  expect(exported.warnings.join(" ")).toMatch(/ignores the retired flag/);
  expect(exported.warnings.join(" ")).toMatch(/stored on the filament itself/);
});

test("reads price per spool from the per-kilogram cost, and the spool label as notes", async () => {
  const withCost = structuredClone(snapshot);
  const parent = withCost.collections.filaments[0] as Record<string, unknown>;
  parent["cost"] = 25;
  (withCost.collections.filaments[1]!.spools![0] as Record<string, unknown>)["label"] = "Roll 3";
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(withCost));
  expect(loaded.spools[0]).toMatchObject({ price: 25, comment: "Roll 3", bedTempMin: 60 });
});

test("every compared field has a destination in Filament DB", async () => {
  const { change } = await planUpdate([
    ["vendor", "Prusament", "Acme"],
    ["material", "PLA", "PETG"],
    ["name", "Red", "Crimson"],
    ["colors", ["FF0000"], ["00FF00", "0000FF"]],
    ["diameter", 1.75, 2.85],
    ["density", 1.24, 1.27],
    ["nozzleTempMin", 205, 230],
    ["nozzleTempMax", 225, 250],
    ["bedTempMin", 60, 80],
    ["initialWeight", 1000, 750],
    ["emptySpoolWeight", 200, 180],
    ["price", 25, 30],
    ["remainingWeight", 500, 400],
    ["purchasedOn", "2025-03-04", "2026-01-01"],
    ["archived", false, true],
    ["comment", null, "Roll 9"],
    ["location", "Drybox A", null],
  ]);
  const calls: Array<[string, unknown]> = [];
  const log = await applyToFilamentDbApp(
    {
      snapshot: async () => snapshot,
      locationIds: async () => new Map(),
      updateFilament: async (id, patch) => void calls.push([`filament ${id}`, patch]),
      updateSpool: async (id, spool, patch) => void calls.push([`spool ${id}/${spool}`, patch]),
      createSpool: async () => {},
    },
    [change],
  );
  expect(log[0]).toMatchObject({ ok: true });
  expect(calls).toEqual([
    [
      "filament f2",
      {
        vendor: "Acme",
        type: "PETG",
        colorName: "Crimson",
        color: "#00FF00",
        secondaryColors: ["#0000FF"],
        diameter: 2.85,
        density: 1.27,
        "temperatures.nozzleRangeMin": 230,
        "temperatures.nozzleRangeMax": 250,
        "temperatures.bed": 80,
        netFilamentWeight: 750,
        spoolWeight: 180,
        cost: 40,
      },
    ],
    [
      "spool f2/s1",
      {
        remainingWeight: 400,
        purchaseDate: "2026-01-01",
        retired: true,
        label: "Roll 9",
        locationId: null,
      },
    ],
  ]);
});

test("a snapshot export applies filament fields and uses the new empty-spool weight", async () => {
  const { loaded, change } = await planUpdate([
    ["colors", ["FF0000"], ["00FF00"]],
    ["emptySpoolWeight", 200, 100],
    ["remainingWeight", 500, 400],
    ["nozzleTempMin", 205, 230],
  ]);
  const result = exportFilamentDbApp(loaded as never, [change]);
  const out = JSON.parse(result.json) as typeof snapshot;
  const variant = out.collections.filaments[1] as Record<string, unknown>;
  expect(variant).toMatchObject({
    color: "#00FF00",
    spoolWeight: 100,
    temperatures: { nozzleRangeMin: 230 },
  });
  // 400 g of filament on a spool that now weighs 100 g.
  expect((variant["spools"] as Array<Record<string, unknown>>)[0]).toMatchObject({
    totalWeight: 500,
  });
});

test("changing emptySpoolWeight alone adjusts totalWeight in snapshot export so remainingWeight is preserved", async () => {
  const { loaded, change } = await planUpdate([["emptySpoolWeight", 200, 120]]);
  const result = exportFilamentDbApp(loaded as never, [change]);
  const reloaded = await loadInventoryFile("filamentDbApp", result.json);
  expect(reloaded.spools[0]).toMatchObject({
    emptySpoolWeight: 120,
    remainingWeight: 500,
  });
});

async function planFor(sourceId: string, fields: Array<[string, unknown, unknown]>) {
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(snapshot));
  return {
    kind: "update",
    source: "filamentDbApp",
    groupId: `g-${sourceId}`,
    spool: loaded.spools.find((s) => s.sourceId === sourceId)!,
    links: {},
    changes: fields.map(([field, from, to]) => ({ field, from, to })),
  } as unknown as PlannedChange;
}

function recordingClient(overrides: Record<string, unknown> = {}) {
  const sent: unknown[] = [];
  const client = {
    snapshot: async () => snapshot,
    locationIds: async () => new Map<string, string>(),
    createSpool: async () => {},
    updateFilament: async (id: string, patch: object) => {
      sent.push(["filament", id, patch]);
    },
    updateSpool: async (_f: string, id: string, patch: object) => {
      sent.push(["spool", id, patch]);
    },
    ...overrides,
  };
  return { client, sent };
}

test("spools of one filament that want different filament fields are refused, not overwritten", async () => {
  const a = await planFor("s1", [["material", "PLA", "PETG"]]);
  const b = await planFor("s2", [["material", "PLA", "ABS"]]);
  const { client, sent } = recordingClient();
  const log = await applyToFilamentDbApp(client, [a, b]);
  expect(log.map((entry) => entry.ok)).toEqual([false, false]);
  expect(log[0]!.message).toContain("shared by several spools");
  expect(sent).toEqual([]);
});

test("an unrelated spool update cannot apply another spool's rejected tare", async () => {
  const expanded = structuredClone(snapshot);
  const spools = expanded.collections.filaments[1]!.spools as Array<{
    _id?: string;
    totalWeight?: number;
  }>;
  spools.push({ _id: "s3", totalWeight: 700 });
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(expanded));
  const third = {
    ...(await planFor("s1", [["lotNr", null, "L9"]])),
    spool: loaded.spools.find(({ sourceId }) => sourceId === "s3")!,
  };
  const a = await planFor("s1", [["emptySpoolWeight", 200, 250]]);
  const b = await planFor("s2", [["emptySpoolWeight", 200, 300]]);
  const { client, sent } = recordingClient({ snapshot: async () => expanded });
  const log = await applyToFilamentDbApp(client, [a, b, third]);
  expect(log.map(({ ok }) => ok)).toEqual([false, false, true]);
  expect(sent).toEqual([["spool", "s3", { lotNumber: "L9" }]]);
});

test("snapshot export leaves skipped entries untouched and uses inherited tare on clear", async () => {
  const expanded = structuredClone(snapshot);
  const variant = expanded.collections.filaments[1]! as Record<string, unknown>;
  variant["spoolWeight"] = 250;
  const input = [null, ...expanded.collections.filaments];
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(input));
  const change = {
    ...(await planFor("s1", [["emptySpoolWeight", 250, null]])),
    spool: loaded.spools[0]!,
  };
  const result = exportFilamentDbApp(loaded as never, [change]);
  expect(JSON.parse(result.json)[0]).toBeNull();
  const reloaded = await loadInventoryFile("filamentDbApp", result.json);
  expect(reloaded.spools[0]).toMatchObject({ emptySpoolWeight: 200, remainingWeight: 450 });
});

test("spools of one filament that agree write the shared fields once", async () => {
  const a = await planFor("s1", [
    ["material", "PLA", "PETG"],
    ["remainingWeight", 500, 400],
  ]);
  const b = await planFor("s2", [
    ["material", "PLA", "PETG"],
    ["remainingWeight", 0, 50],
  ]);
  const { client, sent } = recordingClient();
  const log = await applyToFilamentDbApp(client, [a, b]);
  expect(log.map((entry) => entry.ok)).toEqual([true, true]);
  expect(sent.filter((entry) => (entry as unknown[])[0] === "filament")).toEqual([
    ["filament", "f2", { type: "PETG" }],
  ]);
  expect(sent.filter((entry) => (entry as unknown[])[0] === "spool")).toHaveLength(2);
});

test("a later create sees filament fields saved by an earlier update", async () => {
  const update = await planFor("s1", [["material", "PLA", "PETG"]]);
  const backend = structuredClone(snapshot);
  const created: Array<[string, object]> = [];
  const client = {
    snapshot: async () => structuredClone(backend),
    locationIds: async () => new Map<string, string>(),
    updateFilament: async (id: string, patch: Record<string, unknown>) => {
      const filament = backend.collections.filaments.find((entry) => entry._id === id)!;
      Object.assign(filament, patch);
    },
    updateSpool: async () => {},
    createSpool: async (id: string, body: object) => {
      created.push([id, body]);
    },
  };

  const log = await applyToFilamentDbApp(client, [
    update,
    createChange({ material: "PETG", location: null }),
  ]);
  expect(log.map((entry) => entry.ok)).toEqual([true, true]);
  expect(created).toHaveLength(1);
  expect(created[0]![0]).toBe("f2");
});

test("a spool deleted since the inventory loaded is reported and not written", async () => {
  const change = await planFor("s1", [["remainingWeight", 500, 400]]);
  const gone = structuredClone(snapshot);
  gone.collections.filaments[1]!.spools = [];
  const { client, sent } = recordingClient({ snapshot: async () => gone });
  const log = await applyToFilamentDbApp(client, [change]);
  expect(log[0]).toMatchObject({ ok: false });
  expect(log[0]!.message).toContain("no longer exists");
  expect(sent).toEqual([]);
});

test("a spool update that fails after the filament was saved says so", async () => {
  const change = await planFor("s1", [
    ["material", "PLA", "PETG"],
    ["remainingWeight", 500, 400],
  ]);
  const { client } = recordingClient({
    updateSpool: async () => {
      throw new Error("boom");
    },
  });
  const log = await applyToFilamentDbApp(client, [change]);
  expect(log[0]!.ok).toBe(false);
  expect(log[0]!.message).toContain("The filament fields were already saved");
});

test("a sibling ordered before the tare change is sent the new tare and its weight, once", async () => {
  const sibling = await planFor("s2", [["remainingWeight", 0, 50]]);
  const tare = await planFor("s1", [["emptySpoolWeight", 200, 250]]);
  const { client, sent } = recordingClient();
  const log = await applyToFilamentDbApp(client, [sibling, tare]);
  expect(log.map((entry) => entry.ok)).toEqual([true, true]);
  expect(log.map((entry) => entry.message).join(" ")).not.toContain("not update");
  expect(sent).toEqual([
    ["filament", "f2", { spoolWeight: 250 }],
    ["spool", "s2", { remainingWeight: 50 }],
    ["spool", "s1", { remainingWeight: 500 }],
  ]);
});

test("a new spool is converted with the empty-spool weight the plan sets", async () => {
  const tare = await planFor("s1", [["emptySpoolWeight", 200, 250]]);
  const created: unknown[] = [];
  const { client } = recordingClient({
    createSpool: async (_id: string, body: unknown) => {
      created.push(body);
    },
  });
  await applyToFilamentDbApp(client, [createChange({ location: null }), tare]);
  expect(created).toEqual([expect.objectContaining({ totalWeight: 1050 })]);
});

test("errors from Filament DB keep the upstream message, and 403 names the proxy", async () => {
  const reply = (status: number, body: string) => async () => new Response(body, { status });
  await expect(
    new FilamentDbAppClient({
      baseUrl: "http://x",
      fetchImpl: reply(400, JSON.stringify({ error: "Invalid weight" })),
    }).snapshot(),
  ).rejects.toThrow(/400.*: Invalid weight/);
  await expect(
    new FilamentDbAppClient({
      baseUrl: "http://x",
      fetchImpl: reply(500, "x".repeat(2000)),
    }).snapshot(),
  ).rejects.toThrow(/^.{0,420}$/);
  await expect(
    new FilamentDbAppClient({ baseUrl: "http://x", fetchImpl: reply(403, "") }).snapshot(),
  ).rejects.toThrow(/reverse proxy/);
  await expect(
    new FilamentDbAppClient({ baseUrl: "http://x", fetchImpl: reply(401, "") }).snapshot(),
  ).rejects.toThrow(/FILAMENT_DB_API_KEY/);
});

test("an empty new spool is skipped with a warning instead of aborting the exports", async () => {
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(snapshot));
  const empty = createChange({
    remainingWeight: null,
    initialWeight: null,
    location: null,
    purchasedOn: null,
  });
  const result = exportFilamentDbApp(loaded as never, [empty, createChange({ location: null })], {
    now: () => 0,
    randomUUID: () => "0123456789abcdef0123456789abcdef",
  });
  expect(result.created).toBe(1);
  expect(result.warnings.join(" ")).toContain("Skipped a new spool");
  const missing = createChange({ vendor: "Nobody" });
  expect(
    exportFilamentDbApp(loaded as never, [missing], { now: () => 0, randomUUID: () => "a" }),
  ).toMatchObject({ created: 0 });
  const csv = exportFilamentDbAppCsv(loaded as never, [empty]);
  expect(csv.created).toBe(0);
  expect(csv.csv.trim().split("\n")).toHaveLength(1);
  expect(csv.warnings.join(" ")).toContain("Skipped a new spool");
});

test("CSV updates guard unchanged snapshot text cells against spreadsheet formulas", async () => {
  const source = structuredClone(snapshot);
  const sourceSpool = source.collections.filaments[1]!.spools![0]! as Record<string, unknown>;
  sourceSpool["label"] = "=1+1";
  sourceSpool["lotNumber"] = "@SUM(A1:A2)";
  const loaded = await loadInventoryFile("filamentDbApp", JSON.stringify(source));
  const spool = loaded.spools.find((item) => item.sourceId === "s1")!;
  const change = {
    kind: "update",
    source: "filamentDbApp",
    groupId: "formula-csv",
    spool,
    links: {},
    changes: [{ field: "location", from: "Drybox A", to: "Shelf B" }],
  } as unknown as PlannedChange;
  const result = exportFilamentDbAppCsv(loaded as never, [change]);
  expect(result.csv).toContain("'=1+1");
  expect(result.csv).toContain("'@SUM(A1:A2)");
  expect(result.csv).toContain(",s1,abc123\r\n");
});

test("clearing a variant's nozzle temperature warns that the template's value stays in effect", async () => {
  const { loaded, change } = await planUpdate([["nozzleTempMin", 205, null]]);
  const result = exportFilamentDbApp(loaded as never, [change]);
  expect(result.warnings.join(" ")).toContain("inherited from the template");
});

test("a new CSV row guards the filament and vendor borrowed from an unguarded spool CSV", async () => {
  const loaded = await loadInventoryFile(
    "filamentDbApp",
    'filament,vendor,spoolId,totalWeight,spoolWeight\n"=SUM(1)",+Acme,s1,500,200\n',
  );
  const twin = loaded.spools[0]!;
  const exported = await exportInventory("filamentDbApp", loaded, [
    {
      kind: "create",
      source: "filamentDbApp",
      groupId: "twin",
      values: { ...twin, remainingWeight: 300, location: "Shelf" },
      links: {},
      groupIds: {},
    },
  ]);
  const row = (await import("../../file-formats/tabular")).parseRows(exported.text)[0]!;
  expect(row).toMatchObject({ filament: "'=SUM(1)", vendor: "'+Acme" });
});
