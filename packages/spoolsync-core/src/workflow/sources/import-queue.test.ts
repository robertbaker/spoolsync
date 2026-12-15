import { describe, expect, it } from "bun:test";

import type { LoadResult } from "../../core/model";
import { makeSpool } from "../../core/testing";
import {
  ImportQueue,
  MAX_IMPORT_BATCH,
  MAX_IMPORT_FILE_BYTES,
  type ImportQueueDependencies,
  type ImportTask,
  type QueuedFile,
} from "./import-queue";

const file = (name: string, size = 3): QueuedFile => ({
  name,
  size,
  arrayBuffer: async () => new ArrayBuffer(size > 8 ? 8 : size),
});

const result: LoadResult = {
  source: "spoolman",
  spools: [makeSpool("spoolman", "1")],
  warnings: [],
  loadedAt: "2026-01-01T00:00:00.000Z",
};

function setup(overrides: Partial<ImportQueueDependencies<QueuedFile>> = {}) {
  let tasks: readonly ImportTask[] = [];
  const stored: LoadResult[] = [];
  const queue = new ImportQueue<QueuedFile>({
    revisions: {
      foreignRevision: () => 0,
      startFileRead: () => 1,
      claimFileStore: () => true,
    },
    detect: async () => [{ source: "spoolman", spoolCount: 1 }],
    load: async () => result,
    canMap: () => false,
    store: (loaded) => void stored.push(loaded),
    loaded: () => {},
    publish: (next) => {
      tasks = next;
    },
    ...overrides,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { queue, stored, settle, tasks: () => tasks };
}

describe("ImportQueue", () => {
  it("loads each file and reports the outcome", async () => {
    const { queue, stored, settle, tasks } = setup();
    queue.add([file("a.csv"), file("b.csv")]);
    await settle();
    expect(stored).toHaveLength(2);
    expect(tasks().map((task) => task.status)).toEqual(["loaded", "loaded"]);
  });

  it("refuses oversize files and files past the batch limit", async () => {
    const { queue, settle, tasks } = setup();
    const extra = Array.from({ length: MAX_IMPORT_BATCH }, (_, index) => file(`${index}.csv`));
    queue.add([file("big.csv", MAX_IMPORT_FILE_BYTES + 1), ...extra]);
    await settle();
    expect(tasks()[0]?.notice).toEqual({ kind: "too-big" });
    expect(tasks().at(-1)?.notice).toEqual({ kind: "batch-full", count: MAX_IMPORT_BATCH });
  });

  it("waits for a choice between formats before going on", async () => {
    const { queue, stored, settle, tasks } = setup({
      detect: async () => [
        { source: "spoolman", spoolCount: 1 },
        { source: "spoolstock", spoolCount: 1 },
      ],
    });
    queue.add([file("a.csv"), file("b.csv")]);
    await settle();
    expect(tasks().map((task) => task.status)).toEqual(["choice", "queued"]);
    await queue.choose(tasks()[0]!, "spoolman");
    expect(stored).toHaveLength(1);
  });

  it("stores nothing when the source changed during the read", async () => {
    const { queue, stored, settle, tasks } = setup({
      revisions: {
        foreignRevision: () => 0,
        startFileRead: () => 1,
        claimFileStore: () => false,
      },
    });
    queue.add([file("a.csv")]);
    await settle();
    expect(stored).toHaveLength(0);
    expect(tasks()[0]?.notice).toEqual({ kind: "source-changed", source: "spoolman" });
  });

  it("stops storing once disposed", async () => {
    const { queue, stored, settle } = setup();
    queue.add([file("a.csv")]);
    queue.dispose();
    await settle();
    expect(stored).toHaveLength(0);
  });
});
