import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  SpoolmanClient,
  applyToSpoolman,
  spoolmanToCommon,
} from "@spoolsync/core/adapters/spoolman";
import { createFakeSpoolman } from "@spoolsync/core/adapters/spoolman/fake-server";
import type { PlannedUpdate } from "@spoolsync/core/core/compare";
import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
import { planRollback } from "@spoolsync/core/workflow";

import {
  clearSyncHistory,
  readSyncHistory,
  recordSyncHistory,
} from "~/lib/browser/storage/sync-history";
import { ApplyController } from "~/scripts/sync/apply-controller";

import { readHistoryRollback, withWorkspaceRollback } from "./write-history";

beforeEach(clearSyncHistory);
afterEach(clearSyncHistory);

test("reopens a receipt for landed fields from failed and normalized writes", async () => {
  const identity = "http://spoolman.test";
  const vendor = { id: 1, name: "Example" };
  const filament = {
    id: 10,
    name: "Black",
    material: "PLA",
    density: 1.24,
    diameter: 1.75,
    vendor,
  };
  const second = { ...filament, id: 11 };
  const server = createFakeSpoolman({
    vendors: [vendor],
    filaments: [filament, second],
    spools: [
      { id: 51, filament, location: "Shelf A", archived: false },
      { id: 52, filament: second, location: "Shelf B", archived: false },
    ],
  });
  const client = new SpoolmanClient(
    { baseUrl: identity },
    (url, init) =>
      init?.method === "PATCH" && String(url).endsWith("/spool/51")
        ? Promise.resolve(new Response('{"message":"Spool patch rejected"}', { status: 400 }))
        : server.fetchImpl(url, init),
    "http:",
  );
  const inventory = async (): Promise<LoadResult> => ({
    source: "spoolman",
    origin: "api",
    connectionId: identity,
    loadedAt: new Date().toISOString(),
    spools: (await client.listSpools()).map(spoolmanToCommon),
    warnings: [],
  });
  const before = await inventory();
  const desired = "X".repeat(80);
  const changes: PlannedUpdate[] = [
    {
      kind: "update",
      source: "spoolman",
      groupId: "partial",
      spool: before.spools[0]!,
      changes: [
        { field: "density", from: 1.24, to: 1.3 },
        { field: "location", from: "Shelf A", to: "Shelf C" },
      ],
      links: {},
    },
    {
      kind: "update",
      source: "spoolman",
      groupId: "normalized",
      spool: before.spools[1]!,
      changes: [{ field: "location", from: "Shelf B", to: desired }],
      links: {},
    },
  ];
  const context = { loaded: new Map<SourceId, LoadResult>([["spoolman", before]]), onApplied() {} };
  const controller = new ApplyController(
    {
      spoolman: {
        changedMessage: "Reload the inventory",
        connect: () => ({
          identity,
          description: "Spoolman",
          apply: async (plan, progress) => ({
            log: await applyToSpoolman(client, plan, progress),
            inventory: await inventory(),
          }),
        }),
      },
    },
    context,
    () => {},
    () => true,
    recordSyncHistory,
    {
      enabled: () => false,
      build: () => {
        throw new Error("The history receipt does not require a downloadable backup");
      },
      save() {},
      historyRecord: withWorkspaceRollback,
    },
  );
  await controller.run("spoolman", changes, document.createElement("div"));
  const [entry] = readSyncHistory();
  expect(entry).toMatchObject({ succeeded: 1, failed: 1 });
  const saved = readHistoryRollback(entry!.rollbackId!);
  expect(saved?.document.updates).toMatchObject([
    { sourceId: "51", changes: [{ field: "density", before: 1.24, after: 1.3 }] },
    { sourceId: "52", changes: [{ field: "location", before: "Shelf B", after: "X".repeat(64) }] },
  ]);
  const preview = planRollback(saved!.document, await inventory(), { exact: true });
  expect(preview.changes.flatMap((change) => change.changes)).toEqual([
    { field: "density", from: 1.3, to: 1.24 },
    { field: "location", from: "X".repeat(64), to: "Shelf B" },
  ]);
});
