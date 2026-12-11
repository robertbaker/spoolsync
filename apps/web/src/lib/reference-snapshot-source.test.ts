import { describe, expect, test } from "bun:test";

import { encodeSnapshot, type ReferenceSnapshot } from "@spoolsync/core/core/reference";

import { REFERENCE_SNAPSHOT_BASE, createSnapshotSource } from "./reference-snapshot-source";

const snapshot: ReferenceSnapshot = {
  providerId: "openfilamentdatabase",
  generatedAt: 1_700_000_000_000,
  sourceToken: "token",
  source: "https://api.openfilamentdatabase.org/json/all.json",
  attribution: "Open Filament Database (openfilamentdatabase.org)",
  license: "MIT",
  skipped: 0,
  filaments: [
    {
      id: "a",
      providerId: "openfilamentdatabase",
      providerLabel: "Open Filament Database",
      vendor: "Example",
      name: "PLA Basic",
      material: "PLA",
      colorName: "Blue",
      colorHex: "1F4FD6",
      colorHexes: ["1F4FD6"],
      diameter: 1.75,
      density: 1.24,
      nozzleTempMin: 190,
      nozzleTempMax: 220,
      bedTempMin: 50,
      bedTempMax: 60,
      initialWeight: 1000,
      emptySpoolWeight: 200,
      price: null,
      barcode: null,
      url: null,
      sourceUrl: null,
      imageUrl: null,
      dryingTemp: null,
      dryingHours: null,
      buyLinks: [],
      attribution: "Open Filament Database (openfilamentdatabase.org)",
      license: "MIT",
    },
  ],
};

describe("createSnapshotSource", () => {
  test("reads the website's snapshot across origins without credentials", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const source = createSnapshotSource("https://www.example.test/", async (url, init) => {
      calls.push({ url, init });
      return new Response(encodeSnapshot(snapshot));
    });
    const loaded = await source.load("openfilamentdatabase");
    expect(loaded?.filaments.map((filament) => filament.id)).toEqual(["a"]);
    expect(calls[0]?.url).toBe("https://www.example.test/reference/openfilamentdatabase.json");
    expect(calls[0]?.init).toMatchObject({ mode: "cors", credentials: "omit" });
  });

  test("a missing, blocked or non-JSON snapshot gives null", async () => {
    const missing = createSnapshotSource(
      "https://www.example.test/",
      async () => new Response("", { status: 404 }),
    );
    const blocked = createSnapshotSource("https://www.example.test/", async () => {
      throw new TypeError("Failed to fetch");
    });
    const shell = createSnapshotSource(
      "https://www.example.test/",
      async () => new Response("<!doctype html><title>SpoolSync</title>"),
    );
    expect(await missing.load("openfilamentdatabase")).toBeNull();
    expect(await blocked.load("openfilamentdatabase")).toBeNull();
    expect(await shell.load("openfilamentdatabase")).toBeNull();
  });

  test("defaults to the website's origin", () => {
    expect(REFERENCE_SNAPSHOT_BASE).toBe("https://www.spoolsync.com/");
  });
});
