import { expect, test } from "bun:test";

import { buildRollback, planRollback } from "../../workflow/rollback/rollback";
import { applyToSpoolman } from "./apply";
import { SpoolmanClient } from "./client";
import { createFakeSpoolman } from "./fake-server";
import { spoolmanToCommon } from "./map";
import type { SpoolmanFilament, SpoolmanSpool } from "./schema";

const vendor = { id: 1, name: "Example" };
const filament: SpoolmanFilament = {
  id: 10,
  name: "Test PLA",
  material: "PLA",
  density: 1.24,
  diameter: 1.75,
  weight: 1000,
  vendor,
};
const spool = (id: number): SpoolmanSpool => ({
  id,
  filament,
  initial_weight: 1000,
  remaining_weight: 700,
  used_weight: 300,
  archived: false,
  extra: {},
});

test("a rollback skips stale writes even if the spool changes after the adapter's batch read", async () => {
  const spools = [spool(41), spool(42)];
  const fake = createFakeSpoolman({ vendors: [vendor], filaments: [filament], spools });
  const client = new SpoolmanClient(
    { baseUrl: "http://spoolman.test" },
    (url, init) => {
      if (new URL(url).pathname.endsWith("/spool/41") && init?.method === "GET") {
        fake.spools.get(41)!.remaining_weight = 699;
        fake.spools.get(41)!.used_weight = 301;
      }
      return fake.fetchImpl(url, init);
    },
    "http:",
  );
  const inventory = spools.map(spoolmanToCommon);
  const document = buildRollback(
    "spoolman",
    inventory.map((spool) => ({
      kind: "update",
      source: "spoolman",
      groupId: spool.sourceId,
      spool,
      links: {},
      changes: [{ field: "remainingWeight", from: 640, to: 700 }],
    })),
    { target: "Example", now: new Date("2026-01-01") },
  );
  const plan = planRollback(document, {
    source: "spoolman",
    origin: "api",
    loadedAt: "",
    spools: inventory,
    warnings: [],
  });

  const log = await applyToSpoolman(client, plan.changes);

  expect(log.map(({ ok }) => ok)).toEqual([false, true]);
  expect(log[0]?.message).toContain("changed after the rollback was reviewed");
  expect(fake.spools.get(41)?.remaining_weight).toBe(699);
  expect(fake.spools.get(42)?.remaining_weight).toBe(640);
  expect(fake.requests.filter(({ method }) => method === "PATCH").map(({ path }) => path)).toEqual([
    "/spool/42",
  ]);
});

test("a rollback rechecks the spool after a filament write and records the partial restore", async () => {
  const raw = spool(41);
  const fake = createFakeSpoolman({ vendors: [vendor], filaments: [filament], spools: [raw] });
  const client = new SpoolmanClient(
    { baseUrl: "http://spoolman.test" },
    async (url, init) => {
      const response = await fake.fetchImpl(url, init);
      if (new URL(url).pathname.endsWith("/filament/10") && init?.method === "PATCH") {
        fake.spools.get(41)!.remaining_weight = 699;
        fake.spools.get(41)!.used_weight = 301;
      }
      return response;
    },
    "http:",
  );
  const [result] = await applyToSpoolman(client, [
    {
      kind: "update",
      source: "spoolman",
      groupId: "rollback:41",
      spool: spoolmanToCommon(raw),
      links: {},
      requireUnchanged: true,
      changes: [
        { field: "density", from: 1.24, to: 1.3 },
        { field: "remainingWeight", from: 700, to: 640 },
      ],
    },
  ]);

  expect(result).toMatchObject({
    ok: false,
    writtenUpdate: {
      sourceId: "41",
      changes: [{ field: "density", from: 1.24, to: 1.3 }],
    },
  });
  expect(fake.spools.get(41)?.remaining_weight).toBe(699);
  expect(fake.requests.filter(({ method }) => method === "PATCH").map(({ path }) => path)).toEqual([
    "/filament/10",
  ]);
});
