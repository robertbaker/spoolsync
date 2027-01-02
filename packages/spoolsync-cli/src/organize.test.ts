import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { createFakeSpoolman } from "@spoolsync/core/adapters/spoolman/fake-server";
import { parseOrganizeState } from "@spoolsync/core/workflow";

import { ExecutionError } from "./execution";
import { parseOrganizeArgs, runOrganize, type OrganizeDependencies } from "./organize";
import { defaultDependencies, type CliOutput } from "./runtime";
import { writeTextAtomic as defaultTextWriter } from "./user-config";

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

test("exports the current storage plan as CSV with --export-plan", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const outPlan = path.join(directory, "out.csv");
    await writeFile(inventory, JSON.stringify([spool(1, "Shelf A", "Red")]));
    const files = new Map<string, string>();
    const logs: string[] = [];
    const output: CliOutput = {
      log: (text: string) => logs.push(text),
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
        "--export-plan",
        outPlan,
      ],
      output,
      {
        cli: defaultDependencies,
        writeText: async (file, text) => {
          files.set(file, text);
        },
        readKey: async () => "q",
        interactive: false,
      },
    );
    const csv = files.get(outPlan) ?? "";
    expect(csv).toContain("Target Location");
    expect(csv).toContain("Shelf A");
    expect(logs.some((entry) => entry.includes(outPlan))).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("renames and empties storage units via CLI flags", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(inventory, JSON.stringify([spool(1, "Bookshelf - Tier 1, Slot 1", "Red")]));
    let written = "";
    const output: CliOutput = {
      log() {},
      warn() {},
      error() {},
      setExitCode() {},
      isTTY: false,
    };
    const deps: OrganizeDependencies = {
      cli: defaultDependencies,
      writeText: async (_file, text) => {
        written = text;
        await writeFile(progress, text);
      },
      readKey: async () => "q",
      interactive: false,
    };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--template",
        "shelf",
        "--rename-storage",
        "Bookshelf,Main Rack",
      ],
      output,
      deps,
    );
    let state = parseOrganizeState(written);
    expect(state.layout["Main Rack"]).toBeDefined();
    expect(state.layout["Bookshelf"]).toBeUndefined();
    expect(state.plan["spoolman:1"]).toBe("Main Rack - Tier 1, Slot 1");

    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--empty-storage",
        "Main Rack",
      ],
      output,
      deps,
    );
    state = parseOrganizeState(written);
    expect(state.plan["spoolman:1"]).toBe("");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("--rename-storage rejects more than two names instead of dropping the rest", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    await writeFile(inventory, JSON.stringify([spool(1, "Bookshelf - Tier 1, Slot 1", "Red")]));
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    const deps: OrganizeDependencies = {
      cli: defaultDependencies,
      writeText: async () => {},
      readKey: async () => "q",
      interactive: false,
    };
    await expect(
      runOrganize(
        [
          "--spoolman",
          inventory,
          "--no-user-config",
          "--progress",
          path.join(directory, "p.json"),
          "--rename-storage",
          "a,b,c",
        ],
        output,
        deps,
      ),
    ).rejects.toThrow("--rename-storage needs old,new names.");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("parses --skip-empty, --rearrange-all, and --export-moves", () => {
  const parsed = parseOrganizeArgs(
    ["--arrange", "--skip-empty", "--rearrange-all", "--export-moves", "moves.txt"],
    "p.json",
  );
  expect(parsed.arrange).toBe(true);
  expect(parsed.skipEmpty).toBe(true);
  expect(parsed.rearrangeAll).toBe(true);
  expect(parsed.exportMoves).toBe("moves.txt");
  expect(() => parseOrganizeArgs(["--export-moves"], "p.json")).toThrow(
    "--export-moves needs a value.",
  );
  expect(() => parseOrganizeArgs(["--export-moves", "--spoolman", "a.json"], "p.json")).toThrow(
    "--export-moves needs a value.",
  );
});

test("skips empty spools when arranging with --skip-empty", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(
      inventory,
      JSON.stringify([
        { ...spool(1, "", "Empty Red"), remaining_weight: 0 },
        spool(2, "", "Full Blue"),
      ]),
    );
    let written = "";
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--template",
        "shelf",
        "--arrange",
        "--skip-empty",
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
    expect(state.plan["spoolman:1"]).toBe("");
    expect(state.plan["spoolman:2"]).toBeTruthy();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("lists matching spools after arranging or setting up storage with --find", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(inventory, JSON.stringify([spool(1, "", "Red"), spool(2, "", "Blue")]));
    for (const action of ["--arrange", "--dry-materials=PA"]) {
      const logs: string[] = [];
      const output: CliOutput = {
        log: (line) => logs.push(String(line)),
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
          progress,
          "--template",
          "shelf",
          action,
          "--find",
          "Blue",
        ],
        output,
        {
          cli: defaultDependencies,
          writeText: async () => {},
          readKey: async () => "q",
          interactive: false,
        },
      );
      expect(logs.at(-1)).toBe("1 spool");
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("moves confirmed spools when arranging with --rearrange-all", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(inventory, JSON.stringify([spool(1, "Bookshelf - Tier 3, Slot 1", "Red")]));
    await writeFile(
      progress,
      JSON.stringify({
        version: 1,
        plan: { "spoolman:1": "Bookshelf - Tier 3, Slot 1" },
        decisions: {
          "spoolman:1": {
            status: "placed",
            location: "Bookshelf - Tier 3, Slot 1",
            at: "2026-01-01",
          },
        },
      }),
    );
    let written = "";
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--template",
        "shelf",
        "--arrange",
        "--rearrange-all",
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
    expect(state.plan["spoolman:1"]).toBe("Bookshelf - Tier 1, Slot 1");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("exports planned moves as a plain-text checklist with --export-moves", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    const outMoves = path.join(directory, "moves.txt");
    await writeFile(inventory, JSON.stringify([spool(1, "Old Bin", "Red")]));
    await writeFile(
      progress,
      JSON.stringify({
        version: 1,
        plan: { "spoolman:1": "Shelf A" },
        decisions: {},
      }),
    );
    const files = new Map<string, string>();
    const logs: string[] = [];
    const output: CliOutput = {
      log: (text: string) => logs.push(text),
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
        progress,
        "--export-moves",
        outMoves,
      ],
      output,
      {
        cli: defaultDependencies,
        writeText: async (file, text) => {
          files.set(file, text);
        },
        readKey: async () => "q",
        interactive: false,
      },
    );
    const moves = files.get(outMoves) ?? "";
    expect(moves).toBe("[ ] #1 PLA Red: Old Bin -> Shelf A");
    expect(logs.some((entry) => entry.includes(outMoves))).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("parses --strategy, --dry-materials, and --export-labels, and rejects invalid --strategy", () => {
  const parsed = parseOrganizeArgs(
    [
      "--arrange",
      "--strategy",
      "weight-asc",
      "--dry-materials",
      " petg , abs, PETG ",
      "--export-labels",
      "labels.html",
    ],
    "p.json",
  );
  expect(parsed.strategy).toBe("weight-asc");
  expect(parsed.dryMaterials).toEqual(["PETG", "ABS"]);
  expect(parsed.exportLabels).toBe("labels.html");

  expect(() => parseOrganizeArgs(["--strategy", "random"], "p.json")).toThrow(
    "--strategy must be one of: material-color, material-az, color-material, brand-material, weight-asc, weight-desc.",
  );
  expect(() => parseOrganizeArgs(["--strategy"], "p.json")).toThrow("--strategy needs a value.");
  expect(() => parseOrganizeArgs(["--dry-materials"], "p.json")).toThrow(
    "--dry-materials needs a value.",
  );
  expect(() => parseOrganizeArgs(["--export-labels"], "p.json")).toThrow(
    "--export-labels needs a value.",
  );
});

test("arranges spools using --strategy weight-asc", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(
      inventory,
      JSON.stringify([
        { ...spool(1, "", "Heavy"), remaining_weight: 900 },
        { ...spool(2, "", "Light"), remaining_weight: 100 },
      ]),
    );
    let written = "";
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--template",
        "shelf",
        "--arrange",
        "--strategy",
        "weight-asc",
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
    expect(state.plan["spoolman:2"]).toBe("Bookshelf - Tier 1, Slot 1");
    expect(state.plan["spoolman:1"]).toBe("Bookshelf - Tier 1, Slot 2");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("normalizes and persists --dry-materials", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    await writeFile(inventory, JSON.stringify([spool(1, "", "Red")]));
    let written = "";
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    await runOrganize(
      [
        "--spoolman",
        inventory,
        "--no-user-config",
        "--progress",
        progress,
        "--dry-materials",
        " petg , abs ",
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
    expect(state.dryMaterials).toEqual(["PETG", "ABS"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("exports printable HTML shelf labels with --export-labels", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const progress = path.join(directory, "p.json");
    const outLabels = path.join(directory, "labels.html");
    await writeFile(inventory, JSON.stringify([spool(1, "Bookshelf - Tier 1, Slot 1", "Red")]));
    const files = new Map<string, string>();
    const logs: string[] = [];
    const output: CliOutput = {
      log: (text: string) => logs.push(text),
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
        progress,
        "--template",
        "shelf",
        "--export-labels",
        outLabels,
      ],
      output,
      {
        cli: defaultDependencies,
        writeText: async (file, text) => {
          files.set(file, text);
        },
        readKey: async () => "q",
        interactive: false,
      },
    );
    const html = files.get(outLabels) ?? "";
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Bookshelf");
    expect(html).toContain("PLA");
    expect(logs.some((entry) => entry.includes(outLabels))).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("refuses exports that would overwrite an input inventory", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const original = JSON.stringify([spool(1, "A", "Red")]);
    await writeFile(inventory, original);
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false };
    for (const flag of ["--export-plan", "--export-moves", "--export-labels", "--progress"]) {
      const args = ["--spoolman", inventory, "--no-user-config", "--map", flag, inventory];
      if (flag !== "--progress") args.push("--progress", path.join(directory, "p.json"));
      await expect(
        runOrganize(args, output, {
          cli: defaultDependencies,
          writeText: defaultTextWriter,
          readKey: async () => "q",
          interactive: false,
        }),
      ).rejects.toThrow("Output would overwrite an input inventory");
    }
    expect(await Bun.file(inventory).text()).toBe(original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("protects an Organize plan and an explicit config from being overwritten", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const inventory = path.join(directory, "inventory.json");
    const plan = path.join(directory, "plan.csv");
    const config = path.join(directory, "config.json");
    const originalPlan = "ID,Location\n1,A\n";
    const originalConfig = JSON.stringify({ spoolman: inventory });
    await writeFile(inventory, JSON.stringify([spool(1, "A", "Red")]));
    await writeFile(plan, originalPlan);
    await writeFile(config, originalConfig);
    const output: CliOutput = { log() {}, warn() {}, error() {}, setExitCode() {} };
    for (const [flag, input] of [
      ["--plan", plan],
      ["--config", config],
    ]) {
      await expect(
        runOrganize(
          [
            "--no-user-config",
            "--spoolman",
            inventory,
            "--progress",
            path.join(directory, "p.json"),
            flag!,
            input!,
            "--export-labels",
            input!,
          ],
          output,
        ),
      ).rejects.toThrow("Output would overwrite an input");
    }
    expect(await Bun.file(plan).text()).toBe(originalPlan);
    expect(await Bun.file(config).text()).toBe(originalConfig);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("prints one versioned JSON document for a non-interactive Organize run", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const lines: unknown[] = [];
    const output: CliOutput = {
      log: (line) => lines.push(line),
      warn() {},
      error() {},
      setExitCode() {},
    };
    await runOrganize(
      [
        "--no-user-config",
        "--empty",
        "spoolman",
        "--progress",
        path.join(directory, "p.json"),
        "--find",
        "PLA",
        "--json",
      ],
      output,
    );
    expect(lines.map((line) => JSON.parse(String(line)))).toEqual([
      { schemaVersion: 1, report: "organize", lines: ["0 spools"] },
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a failed second service still reports the first one's rollback file and writes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "organize-"));
  try {
    const progress = path.join(directory, "p.json");
    const inventory = path.join(directory, "inventory.json");
    await writeFile(inventory, JSON.stringify([spool(1, "A", "Red")]));
    const loadedSpoolman = await defaultDependencies.loadInventoryFile(
      "spoolman",
      JSON.stringify([spool(1, "A", "Red")]),
    );
    const loadedOther = {
      ...loadedSpoolman,
      spools: loadedSpoolman.spools.map((item) => ({
        ...item,
        source: "filamentDbApp" as const,
        sourceId: "2",
      })),
    };
    await writeFile(
      progress,
      JSON.stringify({
        version: 1,
        plan: { "1": "Shelf", "2": "Shelf" },
        decisions: {
          "spoolman:1": { status: "placed", location: "Shelf", at: "2026-01-01" },
          "filamentDbApp:2": { status: "placed", location: "Shelf", at: "2026-01-01" },
        },
      }),
    );
    let applies = 0;
    let saves = 0;
    const service = (source: "spoolman" | "filamentDbApp", result: typeof loadedSpoolman) => ({
      source,
      label: source,
      load: async () => result,
      apply: async () => {
        if (++applies === 2) throw new Error("service down");
        return [{ groupId: `${source}:done`, ok: true, message: "ok" }];
      },
    });
    const error = await runOrganize(
      [
        "--spoolman-url",
        "http://localhost:1",
        "--no-user-config",
        "--progress",
        progress,
        "--write-locations",
        "--apply",
      ],
      { log() {}, warn() {}, error() {}, setExitCode() {}, isTTY: false },
      {
        cli: {
          ...defaultDependencies,
          remoteServices: () => [
            service("spoolman", loadedSpoolman),
            service("filamentDbApp", loadedOther),
          ],
          saveRollback: async () => `rollback-${++saves}.json`,
        },
        writeText: defaultTextWriter,
        readKey: async () => "q",
        interactive: false,
      },
    ).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ExecutionError);
    const failure = error as ExecutionError;
    expect(failure.message).toBe("service down");
    expect(failure.rollbackFiles).toEqual(["rollback-1.json", "rollback-2.json"]);
    expect(failure.applied).toHaveLength(1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
