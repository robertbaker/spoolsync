import { expect, test } from "bun:test";
import { rejects } from "node:assert/strict";

import { exportTtag, loadTtag } from ".";
import { buildPlan } from "../../core/compare";
import { matchSpools } from "../../core/match";
import { TigertagCloud } from "./cloud";
import { encodeValue } from "./firestore";
import { diameterId } from "./reference";

test("TigerTag export ignores prototype keys when copying chip backups", () => {
  const loaded = loadTtag(
    JSON.stringify({
      format: "tigertag",
      kind: "ttag",
      version: 1,
      records: [{ uid: "constructor", id_type: 142, weight_available: 500 }],
      rfidBackups: {},
    }),
  );
  const group = matchSpools(loaded.spools).groups[0]!;
  const changes = buildPlan(
    [group],
    new Map([[group.id, { values: { remainingWeight: 400 }, createIn: [] }]]),
  ).get("tigertag")!;
  const file = JSON.parse(exportTtag(loaded, changes).json);
  expect(file.records).toHaveLength(1);
  expect(file.rfidBackups).toBeUndefined();
});

test("TigerTag export keeps own chip backups for included records", () => {
  const loaded = loadTtag(
    JSON.stringify({
      format: "tigertag",
      kind: "ttag",
      version: 1,
      records: [{ uid: "constructor", id_type: 142, weight_available: 500 }],
      rfidBackups: { constructor: { pages: "aa" } },
    }),
  );
  const group = matchSpools(loaded.spools).groups[0]!;
  const changes = buildPlan(
    [group],
    new Map([[group.id, { values: { remainingWeight: 400 }, createIn: [] }]]),
  ).get("tigertag")!;
  const file = JSON.parse(exportTtag(loaded, changes).json);
  expect(file.rfidBackups).toEqual({ constructor: { pages: "aa" } });
});

test("Firestore encoding rejects non-finite numbers and doubles unsafe integers", () => {
  expect(() => encodeValue(Number.NaN)).toThrow(RangeError);
  expect(() => encodeValue(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  expect(encodeValue(1e21)).toEqual({ doubleValue: 1e21 });
  expect(encodeValue(42)).toEqual({ integerValue: "42" });
  expect(encodeValue(1.5)).toEqual({ doubleValue: 1.5 });
});

test("TigerTag rack listing rejects a repeated page token", async () => {
  let requests = 0;
  const cloud = new TigertagCloud(
    {
      uid: "u1",
      email: "me@example.com",
      idToken: "t0",
      refreshToken: "r0",
      expiresAt: Date.now() + 3_600_000,
    },
    () => {},
    async () => {
      requests++;
      if (requests > 2) throw new Error("Pagination should have stopped already");
      return new Response(JSON.stringify({ documents: [], nextPageToken: "repeated" }));
    },
  );
  await rejects(cloud.listRacks(), { code: "INVALID_RESPONSE" });
  expect(requests).toBe(2);
});

test("TigerTag diameter id treats non-finite diameters as unset", () => {
  expect(diameterId(Number.NaN)).toBe(diameterId(null));
  expect(diameterId(Number.POSITIVE_INFINITY)).toBe(diameterId(null));
  expect(diameterId(2.85)).toBe(221);
  expect(diameterId(1.75)).toBe(56);
});
