import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { createFakeSpoolman } from "@spoolsync/core/adapters/spoolman/fake-server";
import { parseOrganizeState } from "@spoolsync/core/workflow";

import { parseOrganizeArgs, runOrganize } from "./organize";
import { defaultDependencies, type CliOutput } from "./runtime";

const spool = (id: number, location: string, name: string) => ({
  id,
  location,
  registered: "2026-01-01T00:00:00Z",
  used_weight: 0,
  used_length: 0,
  remaining_weight: 1000,
  archived: false,
  extra: {},
  filament: {
    id,
    registered: "2026-01-01T00:00:00Z",
    name,
    material: "PLA",
    density: 1.24,
    diameter: 1.75,
    extra: {},
  },
});

test("answers cards from the keyboard and saves each one", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    await writeFile(inventory, JSON.stringify([spool(1, "A", "Red"), spool(2, "B", "Blue")]));
    const keys = ["right", "left", "u", "n"];
    let written = "";
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    await runOrganize(
      ["--spoolman", inventory, "--no-user-config", "--progress", path.join(directory, "p.json")],
      output,
      {
        cli: defaultDependencies,
        writeText: async (_file, text) => {
          written = text;
        },
        readKey: async () => keys.shift() ?? "q",
        interactive: true,
      },
    );
    const { decisions } = parseOrganizeState(written);
    expect(Object.values(decisions).map((decision) => decision.status)).toEqual([
      "placed",
      "missing",
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

// A subprocess, as in cli.test.ts: the test preload's DOM globals break an in-process fetch.
test("previews location writes, then writes them after saving a rollback file", async () => {
  const fake = createFakeSpoolman({ spools: [spool(1, "A", "Red"), spool(2, "B", "Blue")] });
  const server = Bun.serve({
    port: 0,
    fetch: async (request) =>
      fake.fetchImpl(request.url, {
        method: request.method,
        ...(request.method === "GET" ? {} : { body: await request.text() }),
      }),
  });
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const progress = path.join(directory, "p.json");
    await writeFile(
      progress,
      JSON.stringify({
        version: 1,
        plan: { "1": "Shelf" },
        decisions: { "spoolman:1": { status: "placed", location: "Shelf", at: "2026-01-01" } },
      }),
    );
    const run = async (...extra: string[]) => {
      const child = Bun.spawn(
        [
          process.execPath,
          path.join(import.meta.dir, "cli.ts"),
          "organize",
          "--spoolman-url",
          `http://localhost:${server.port}`,
          "--no-user-config",
          "--progress",
          progress,
          "--rollback-dir",
          directory,
          "--write-locations",
          ...extra,
        ],
        { stdout: "pipe", stderr: "pipe" },
      );
      expect(await child.exited).toBe(0);
    };
    const writes = () => fake.requests.filter((request) => request.method !== "GET");

    await run();
    expect(writes()).toEqual([]);

    await run("--apply");
    const patches = writes().filter((request) => request.method === "PATCH");
    expect(patches.map((request) => [request.path, request.body])).toEqual([
      [expect.stringContaining("/spool/1"), { location: "Shelf" }],
    ]);
    expect((await readdir(directory)).some((file) => file.startsWith("spoolsync-rollback-"))).toBe(
      true,
    );
  } finally {
    await server.stop(true);
    await rm(directory, { recursive: true, force: true });
  }
});

test("refuses to arrange and write locations in one run", () => {
  expect(() => parseOrganizeArgs(["--arrange", "--write-locations"], "p.json")).toThrow(
    "run them separately",
  );
});

test("keeps a plan given with the blank template", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const plan = path.join(directory, "plan.csv");
    await writeFile(inventory, JSON.stringify([spool(1, "A", "Red")]));
    await writeFile(plan, "ID,Location\n1,Shelf\n");
    let written = "";
    const output: CliOutput = {
      log() {},
      warn() {},
      error() {},
      setExitCode() {},
      isTTY: false,
    };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        path.join(directory, "p.json"),
        "--plan",
        plan,
        "--template",
        "blank",
      ],
      output,
      {
        cli: defaultDependencies,
        writeText: async (_file, text) => {
          written = text;
        },
        readKey: async () => "q",
        interactive: false,
      },
    );
    const state = parseOrganizeState(written);
    expect(state.plan).toEqual({ "1": "Shelf" });
    expect(state.layout).toEqual({});
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
