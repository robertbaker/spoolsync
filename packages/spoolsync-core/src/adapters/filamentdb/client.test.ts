import { expect, test } from "bun:test";

import { SOURCE_FIELDS } from "../../core/comparison/fields";
import { applyToFilamentDb } from "./apply";
import { FilamentDbClient } from "./client";
import { loadFilamentDbRecords } from "./load";
import { createRecord, updateRecord } from "./records";
import type { FilamentDbSpool } from "./types";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** FilamentDB as it behaves with user management on or off; `/api/spools` never refuses a read. */
function clientFor(
  userManagement: boolean | undefined,
  tokenValid: boolean,
  token?: string,
  probeStatus?: number | "network",
) {
  const paths: string[] = [];
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    token,
    fetchImpl: async (input) => {
      const path = new URL(String(input)).pathname;
      paths.push(path);
      if (path === "/api/config/auth")
        return userManagement === undefined
          ? json({ message: "not found" }, 404)
          : json({ enabled: userManagement });
      if (path === "/api/sync") {
        if (probeStatus === "network") throw new Error("connection reset");
        return json({}, probeStatus ?? (tokenValid ? 200 : 401));
      }
      return json([{ serial: "public" }]);
    },
  });
  return { client, paths };
}

test("the spool list is read directly when user management is off", async () => {
  const { client, paths } = clientFor(false, false);
  expect(await client.listSpools()).toHaveLength(1);
  expect(paths).toEqual(["/api/config/auth", "/api/spools"]);
});

test("a server without the auth config route is read as before", async () => {
  const { client } = clientFor(undefined, false);
  expect(await client.listSpools()).toHaveLength(1);
});

test("failed auth settings do not expose a public-only inventory as complete", async () => {
  const paths: string[] = [];
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    token: "stale",
    fetchImpl: async (input) => {
      paths.push(new URL(String(input)).pathname);
      return json({}, 503);
    },
  });
  await expect(client.listSpools()).rejects.toThrow("Could not check FilamentDB user management");
  expect(paths).toEqual(["/api/config/auth"]);
});

test("duplicate serials are rejected before loading or replacing a spool", async () => {
  const records = [
    { serial: "a", type: "PLA" },
    { serial: "a", type: "TPU" },
  ];
  expect(() => loadFilamentDbRecords(records)).toThrow('Duplicate FilamentDB spool serial "a"');
  const [spool] = loadFilamentDbRecords([records[0]]).spools;
  let saves = 0;
  await expect(
    applyToFilamentDb(
      {
        listSpools: async () => records,
        saveSpool: async () => {
          saves++;
        },
      },
      [
        {
          kind: "update",
          source: "filamentdb",
          groupId: "group",
          links: {},
          spool: spool!,
          changes: [{ field: "material", from: "PLA", to: "PETG" }],
        },
      ],
    ),
  ).rejects.toThrow('Duplicate FilamentDB spool serial "a"');
  expect(saves).toBe(0);
});

test("guarded rollback rechecks selected fields at the FilamentDB write boundary", async () => {
  const record = { serial: "a", type: "PLA", weightRemaining: 500 };
  const [spool] = loadFilamentDbRecords([record]).spools;
  let reads = 0;
  let saves = 0;
  const log = await applyToFilamentDb(
    {
      listSpools: async () => [{ ...record, weightRemaining: ++reads === 1 ? 500 : 450 }],
      saveSpool: async () => {
        saves++;
      },
    },
    [
      {
        kind: "update",
        source: "filamentdb",
        groupId: "group",
        links: {},
        spool: spool!,
        requireUnchanged: true,
        changes: [{ field: "remainingWeight", from: 500, to: 600 }],
      },
    ],
  );
  expect(log[0]).toMatchObject({ ok: false, message: expect.stringContaining("changed after") });
  expect(saves).toBe(0);
});

test("a partial list is refused when no token is set", async () => {
  await expect(clientFor(true, false).client.listSpools()).rejects.toThrow(
    "hides private spools without a session token",
  );
});

test("a partial list is refused when the token has expired", async () => {
  await expect(clientFor(true, false, "old").client.listSpools()).rejects.toThrow(
    "refused the session token",
  );
});

test("a failing sign-in probe is a clear error, not a skipped guard", async () => {
  for (const status of [403, 500, 503, 302] as const)
    await expect(clientFor(true, true, "good", status).client.listSpools()).rejects.toThrow(
      "Could not verify the FilamentDB sign-in",
    );
  await expect(clientFor(true, true, "good", "network").client.listSpools()).rejects.toThrow(
    "Could not verify the FilamentDB sign-in",
  );
});

test("a valid token reads the list", async () => {
  expect(await clientFor(true, true, "good").client.listSpools()).toHaveLength(1);
});

test("archived is neither compared nor written, because `deleted` is FilamentDB's recycle bin", () => {
  expect(SOURCE_FIELDS.filamentdb.has("archived")).toBe(false);

  const record: FilamentDbSpool = { serial: "A1", lastUpdated: 1 };
  updateRecord(
    record,
    {
      kind: "update",
      source: "filamentdb",
      groupId: "g",
      links: {},
      changes: [{ field: "archived", from: false, to: true }],
    } as unknown as Parameters<typeof updateRecord>[1],
    () => {},
  );
  expect(record).not.toHaveProperty("deleted");

  const warnings: string[] = [];
  const created = createRecord(
    { archived: true, colors: [] } as unknown as Parameters<typeof createRecord>[0],
    "FilamentDB new",
    (message) => warnings.push(message),
  );
  expect(created).not.toHaveProperty("deleted");
  expect(warnings).toContain(
    "FilamentDB new: FilamentDB has no archived state, so this spool is active.",
  );
});

test("the session check uses a CORS-enabled endpoint, never /api/auth/*", async () => {
  const { client, paths } = clientFor(true, true, "good");
  await client.listSpools();
  expect(paths).toEqual(["/api/config/auth", "/api/sync", "/api/spools"]);
});

test("an emptied material keeps FilamentDB's required type and warns", () => {
  const record: FilamentDbSpool = { serial: "A1", type: "PLA" };
  const warnings: string[] = [];
  updateRecord(
    record,
    {
      kind: "update",
      source: "filamentdb",
      groupId: "g",
      spool: { sourceId: "A1" },
      links: {},
      changes: [{ field: "material", from: "PLA", to: null }],
    } as unknown as Parameters<typeof updateRecord>[1],
    (message) => warnings.push(message),
  );
  expect(record["type"]).toBe("PLA");
  expect(warnings).toEqual([expect.stringContaining("requires a type")]);
});

test("a 403 on a spool write is a permission error, not a bad token", async () => {
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    fetchImpl: async () => json({ error: "Permission denied" }, 403),
  });
  const error = await client.saveSpool({ serial: "A1" }).then(
    () => null,
    (e: Error) => e,
  );
  expect(error?.message).toContain("denied permission");
  expect(error?.message).not.toContain("session token");
});

test("a failed request keeps the upstream error text", async () => {
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    fetchImpl: async () => json({ error: "Invalid serial" }, 400),
  });
  await expect(client.saveSpool({ serial: "A1" })).rejects.toThrow(/400.*: Invalid serial/);
});

test("one client probes the sign-in once for an apply and its reload", async () => {
  const { client, paths } = clientFor(true, true, "good");
  await client.listSpools();
  await client.listSpools();
  expect(paths.filter((path) => path === "/api/sync")).toHaveLength(1);
  expect(paths.filter((path) => path === "/api/config/auth")).toHaveLength(1);
});

test("a verified sign-in is checked again after the interval so an expired token is caught", async () => {
  let clock = 1_000;
  let valid = true;
  const paths: string[] = [];
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    token: "t",
    now: () => clock,
    reverifyMs: 60_000,
    fetchImpl: async (input) => {
      const path = new URL(String(input)).pathname;
      paths.push(path);
      if (path === "/api/config/auth") return json({ enabled: true });
      if (path === "/api/sync") return json({}, valid ? 200 : 401);
      return json([]);
    },
  });
  await client.listSpools();
  clock += 59_000;
  await client.listSpools();
  expect(paths.filter((path) => path === "/api/sync")).toHaveLength(1);
  clock += 2_000;
  valid = false;
  await expect(client.listSpools()).rejects.toThrow(/refused the session token/);
  expect(paths.filter((path) => path === "/api/sync")).toHaveLength(2);
  // A failed check is not remembered.
  await expect(client.listSpools()).rejects.toThrow(/refused the session token/);
  expect(paths.filter((path) => path === "/api/sync")).toHaveLength(3);
});

test("a redirect to another origin is refused, so the session token is not sent there", async () => {
  const seen: string[] = [];
  const client = new FilamentDbClient({
    baseUrl: "http://filamentdb.test",
    token: "secret",
    fetchImpl: async (input) => {
      seen.push(String(input));
      return new Response(null, {
        status: 307,
        headers: { location: "http://evil.test/api/spools" },
      });
    },
  });
  await expect(client.listSpools()).rejects.toThrow(/different address/);
  expect(seen).toEqual(["http://filamentdb.test/api/config/auth"]);
});
