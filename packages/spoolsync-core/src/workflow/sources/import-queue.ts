// Reads dropped or chosen inventory files one at a time. Presentation words the notices; detection,
// parsing, persistence, and request revisions are all injected.
import { SOURCE_IDS, type LoadResult, type SourceId } from "../../core/model";
import type { DetectedInventory } from "./detect";

export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_IMPORT_BATCH = 12;

export interface QueuedFile {
  readonly name: string;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type ImportStatus = "queued" | "reading" | "choice" | "loaded" | "error";

export type ImportNotice =
  | { kind: "too-big" | "reread" | "ambiguous" | "unknown" | "unknown-mappable" }
  | { kind: "batch-full"; count: number }
  | { kind: "source-changed"; source: SourceId }
  | { kind: "loaded"; mapped: boolean; warnings: number }
  | { kind: "failed"; message?: string };

export interface ImportTask<F extends QueuedFile = QueuedFile> {
  id: number;
  file: F;
  status: ImportStatus;
  notice?: ImportNotice;
  source?: SourceId;
  candidates?: DetectedInventory[];
  spoolCount?: number;
  /** Chosen from one service's own picker, so detection is skipped. */
  forcedSource?: SourceId;
  /** No format was detected, but the column mapper can read the file. */
  mappable?: boolean;
  /** What was loaded, for the collapsed preview and import report. */
  result?: LoadResult;
}

export const isPendingImport = ({ status }: ImportTask): boolean =>
  status === "queued" || status === "reading" || status === "choice";

export interface ImportQueueDependencies<F extends QueuedFile> {
  /** Settles which of the competing loads of a source may store its result. */
  revisions: {
    foreignRevision(source: SourceId): number;
    startFileRead(source: SourceId): number;
    claimFileStore(source: SourceId, ticket: number): boolean;
  };
  detect(name: string, input: Uint8Array): Promise<DetectedInventory[]>;
  load(source: SourceId, input: Uint8Array): Promise<LoadResult>;
  canMap(name: string): boolean;
  /** Keeps a parsed inventory; throws when it could not be saved. */
  store(result: LoadResult): void;
  loaded(file: F, result: LoadResult): void;
  publish(tasks: readonly ImportTask<F>[], processing: boolean): void;
}

const failure = (error: unknown): ImportNotice => ({
  kind: "failed",
  ...(error instanceof Error && { message: error.message }),
});

export class ImportQueue<F extends QueuedFile> {
  private tasks: readonly ImportTask<F>[] = [];
  private processing = false;
  private disposed = false;
  private nextId = 1;
  /** Bytes held while a format choice is open; kept off the published tasks. */
  private readonly pendingInput = new Map<number, Uint8Array>();
  private readonly deps: ImportQueueDependencies<F>;

  constructor(dependencies: ImportQueueDependencies<F>) {
    this.deps = dependencies;
  }

  add(files: ArrayLike<F> & Iterable<F>, forcedSource?: SourceId): void {
    if (!files.length) return;
    const room = Math.max(0, MAX_IMPORT_BATCH - this.tasks.filter(isPendingImport).length);
    const tasks = [...files].map((file, index): ImportTask<F> => {
      const id = this.nextId++;
      if (index >= room)
        return {
          id,
          file,
          status: "error",
          notice: { kind: "batch-full", count: MAX_IMPORT_BATCH },
        };
      const tooBig = file.size > MAX_IMPORT_FILE_BYTES;
      return {
        id,
        file,
        ...(forcedSource && { forcedSource, source: forcedSource }),
        status: tooBig ? "error" : "queued",
        ...(tooBig && { notice: { kind: "too-big" } }),
      };
    });
    this.tasks = [...this.tasks, ...tasks];
    this.publish();
    void this.process();
  }

  /** Loads a task as the source the user picked, then carries on with the queue. */
  async choose(task: ImportTask<F>, source: SourceId): Promise<void> {
    const pending = this.tasks.find(({ id }) => id === task.id);
    if (this.disposed || this.processing || pending?.status !== "choice") return;
    this.processing = true;
    try {
      await this.loadAs(pending, source);
    } finally {
      this.processing = false;
      void this.process();
    }
  }

  /** Loads replacement text for a task, such as the column mapper's CSV, as one source. */
  async loadText(task: ImportTask<F>, source: SourceId, text: string): Promise<void> {
    this.pendingInput.set(task.id, new TextEncoder().encode(text));
    await this.loadAs(task, source, this.deps.revisions.foreignRevision(source), true);
  }

  clearFinished(): void {
    this.tasks = this.tasks.filter(isPendingImport);
    this.publish();
  }

  /** Stops the queue; reads still in flight store nothing. */
  dispose(): void {
    this.disposed = true;
    this.pendingInput.clear();
  }

  private publish(): void {
    if (!this.disposed) this.deps.publish(this.tasks, this.processing);
  }

  private update(id: number, change: Partial<ImportTask<F>>): void {
    this.tasks = this.tasks.map((task) => (task.id === id ? { ...task, ...change } : task));
    this.publish();
  }

  private async loadAs(
    task: ImportTask<F>,
    source: SourceId,
    started = this.deps.revisions.foreignRevision(source),
    mapped = false,
  ): Promise<void> {
    const input = this.pendingInput.get(task.id);
    if (!input) {
      this.update(task.id, { status: "error", notice: { kind: "reread" } });
      return;
    }

    this.update(task.id, {
      status: "reading",
      source,
      notice: undefined,
      mappable: false,
      result: undefined,
    });
    const { revisions } = this.deps;
    const ticket = revisions.startFileRead(source);
    try {
      const result = await this.deps.load(source, input);
      if (this.disposed) return;
      if (!result.spools.length && result.warnings.length)
        throw new Error(result.warnings.join(" "));
      if (
        started !== revisions.foreignRevision(source) ||
        !revisions.claimFileStore(source, ticket)
      ) {
        this.update(task.id, { status: "error", notice: { kind: "source-changed", source } });
        return;
      }
      this.deps.store(result);
      this.deps.loaded(task.file, result);
      this.update(task.id, {
        status: "loaded",
        spoolCount: result.spools.length,
        result,
        notice: { kind: "loaded", mapped, warnings: result.warnings.length },
      });
    } catch (error) {
      this.update(task.id, { status: "error", source, notice: failure(error) });
    } finally {
      this.pendingInput.delete(task.id);
    }
  }

  private async process(): Promise<void> {
    if (this.disposed || this.processing || this.tasks.some(({ status }) => status === "choice"))
      return;
    this.processing = true;
    this.publish();
    try {
      for (const task of this.tasks) {
        if (this.disposed) return;
        if (task.status !== "queued") continue;
        this.update(task.id, { status: "reading" });
        // Taken before the file is read, so a load or unload that happens meanwhile wins.
        const revisions = new Map(
          SOURCE_IDS.map((source) => [source, this.deps.revisions.foreignRevision(source)]),
        );
        try {
          const input = new Uint8Array(await task.file.arrayBuffer());
          if (this.disposed) return;
          if (task.forcedSource) {
            this.pendingInput.set(task.id, input);
            await this.loadAs(task, task.forcedSource, revisions.get(task.forcedSource));
            continue;
          }
          const candidates = await this.deps.detect(task.file.name, input);
          if (this.disposed) return;
          if (!candidates.length) {
            const mappable = this.deps.canMap(task.file.name);
            this.update(task.id, {
              status: "error",
              mappable,
              notice: { kind: mappable ? "unknown-mappable" : "unknown" },
            });
            continue;
          }

          this.pendingInput.set(task.id, input);
          if (candidates.length > 1) {
            this.update(task.id, { status: "choice", candidates, notice: { kind: "ambiguous" } });
            break;
          }

          const { source } = candidates[0]!;
          await this.loadAs(task, source, revisions.get(source));
        } catch (error) {
          this.update(task.id, { status: "error", notice: failure(error) });
        }
      }
    } finally {
      this.processing = false;
      this.publish();
      if (
        !this.disposed &&
        !this.tasks.some((task) => task.status === "choice") &&
        this.tasks.some((task) => task.status === "queued")
      )
        queueMicrotask(() => void this.process());
    }
  }
}
