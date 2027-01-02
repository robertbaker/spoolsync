import type { ApplyAndReloadResult } from "@spoolsync/core/apply";
import { ApplyReloadError } from "@spoolsync/core/core/apply-error";
import type { PlannedChange } from "@spoolsync/core/core/compare";
import {
  isWritableSource,
  type ApplyLogEntry,
  type LoadResult,
  type SourceId,
  type WritableSourceId,
} from "@spoolsync/core/core/model";
import { snapshotMatchesTarget } from "@spoolsync/core/core/target";
import type { RollbackDocument } from "@spoolsync/core/workflow";
import { notice } from "@spoolsync/web-shared/browser/notifications";
import { t } from "@spoolsync/web-shared/i18n";

import { confirmDialog } from "../../components/confirm-dialog";
import { cleanErrorText, type SyncHistoryRecord } from "../sync-history/history-storage";

/** What a confirmation should tell the person before anything is written. */
export interface WriteDetails {
  target: string;
  updates: number;
  creations: number;
  /** Whether a rollback file will be saved first. */
  rollback: boolean;
  historyRollback?: boolean;
}

function confirmWriteDialog(message: string, details: WriteDetails): Promise<boolean> {
  const parts = [
    ...(details.updates ? [t("sync.write.updates", { count: details.updates })] : []),
    ...(details.creations ? [t("sync.write.creations", { count: details.creations })] : []),
  ];
  return confirmDialog({
    title: message,
    body: [
      t("sync.write.sentTo", {
        parts:
          parts.length === 2
            ? t("sync.write.and", { first: parts[0]!, second: parts[1]! })
            : parts.join(""),
        target: details.target,
      }),
      details.rollback
        ? t("sync.write.rollback")
        : details.historyRollback
          ? t("sync.write.historyRollback")
          : t("sync.write.noRollback"),
    ],
    confirmLabel: t("sync.write.confirm"),
    tone: "danger",
  });
}

export interface ApplyTarget {
  identity: string;
  description: string;
  apply(
    changes: PlannedChange[],
    progress: (done: number, total: number) => void,
  ): Promise<ApplyAndReloadResult>;
}

/** Resolve credentials at invocation time so saved connections cannot become stale. */
export interface ApplyService {
  changedMessage: string;
  connect(): ApplyTarget | null;
}

/** Saves a record of what is about to change, so a write can be taken back. */
export interface RollbackHook {
  enabled(): boolean;
  build(source: WritableSourceId, changes: PlannedChange[], target: string): RollbackDocument;
  /** Throws when the file could not be saved. */
  save(document: RollbackDocument): void;
  historyRecord?(entry: SyncHistoryRecord, write: CompletedWrite): SyncHistoryRecord;
}

export interface ApplyContext {
  loaded: Map<SourceId, LoadResult>;
  /** Detects changes made by another screen with its own session object. */
  storedInventoryVersion?(source: SourceId): string | null;
  onApplied(): void;
  /**
   * Drops the stored API snapshot and plan choices for a source whose written changes can no longer
   * be trusted (the post-write reload failed). File snapshots are never passed here.
   */
  invalidate?(source: SourceId): void;
}

export interface CompletedWrite {
  identity: string;
  changes: readonly PlannedChange[];
}

function completedWrites(
  source: SourceId,
  changes: PlannedChange[],
  log: ApplyLogEntry[],
): PlannedChange[] {
  if (source !== "spoolman") {
    const successful = new Set(log.filter((item) => item.ok).map((item) => item.groupId));
    return changes.filter((change) => successful.has(change.groupId));
  }
  const writtenUpdates = new Map(
    log.flatMap(({ writtenUpdate }) =>
      writtenUpdate ? [[writtenUpdate.sourceId, writtenUpdate.changes] as const] : [],
    ),
  );
  return changes.flatMap((change, index): PlannedChange[] => {
    if (change.kind === "create") {
      const entry = log[index];
      return entry?.ok && entry.groupId === change.groupId ? [change] : [];
    }
    const fields = writtenUpdates.get(change.spool.sourceId);
    return fields?.length ? [{ ...change, changes: fields }] : [];
  });
}

/** A write stays in flight if the user leaves the screen that started it. */
const applyingSources = new Set<SourceId>();

export class ApplyController {
  readonly logs = new Map<SourceId, ApplyLogEntry[]>();
  /** API targets whose writes may have landed but whose follow-up inventory refresh failed. */
  readonly reloadRequired = new Set<SourceId>();
  private applying = false;
  private readonly services: Partial<Record<SourceId, ApplyService>>;
  private readonly context: ApplyContext;
  private readonly saveInventory: (inventory: LoadResult) => void;
  private readonly confirmWrite: (
    message: string,
    details: WriteDetails,
  ) => boolean | Promise<boolean>;
  private readonly record?: (entry: SyncHistoryRecord) => void;
  private readonly rollback?: RollbackHook;
  private readonly beforeWrite?: () => void;

  constructor(
    services: Partial<Record<SourceId, ApplyService>>,
    context: ApplyContext,
    saveInventory: (inventory: LoadResult) => void,
    confirmWrite: (
      message: string,
      details: WriteDetails,
    ) => boolean | Promise<boolean> = confirmWriteDialog,
    /** Called once per attempted write run, after it finishes (including failed runs). */
    record?: (entry: SyncHistoryRecord) => void,
    /** Called after the write is confirmed and before anything is sent. */
    rollback?: RollbackHook,
    /** Checkpoints a confirmed operation after the rollback file is saved. */
    beforeWrite?: () => void,
  ) {
    this.services = services;
    this.context = context;
    this.saveInventory = saveInventory;
    this.confirmWrite = confirmWrite;
    this.record = record;
    this.rollback = rollback;
    this.beforeWrite = beforeWrite;
  }

  private remember(
    source: SourceId,
    changes: PlannedChange[],
    log: ApplyLogEntry[],
    error?: string,
    identity?: string,
  ): void {
    if (!this.record) return;
    const updates = changes.filter((change) => change.kind === "update").length;
    const failed = log.filter((entry) => !entry.ok).length;
    try {
      const entry: SyncHistoryRecord = {
        source,
        via: "api",
        updates,
        creations: changes.length - updates,
        succeeded: log.length - failed,
        failed,
        ...(error ? { error: cleanErrorText(error) } : {}),
      };
      let record = entry;
      if (identity && this.rollback?.historyRecord) {
        const completed = completedWrites(source, changes, log);
        try {
          record = this.rollback.historyRecord(entry, { identity, changes: completed });
        } catch {
          // The ordinary history entry is still available when the rollback could not be saved.
        }
      }
      this.record(record);
    } catch {
      // A history failure must never hide the result of the write itself.
    }
  }

  async run(source: SourceId, changes: PlannedChange[], status: HTMLElement): Promise<void> {
    if (this.applying) return;
    if (applyingSources.has(source)) {
      status.replaceChildren(notice("info", t("sync.write.alreadyApplying")));
      return;
    }
    const service = this.services[source];
    const target = service?.connect();
    if (!service || !target) return;
    const inventory = this.context.loaded.get(source);
    if (!inventory || !snapshotMatchesTarget(inventory, target.identity)) {
      status.replaceChildren(notice("error", service.changedMessage));
      return;
    }
    const storedVersion = this.context.storedInventoryVersion?.(source);
    const currentTarget = () => {
      if (
        this.context.loaded.get(source) !== inventory ||
        this.context.storedInventoryVersion?.(source) !== storedVersion
      )
        return null;
      const current = service.connect();
      return current?.identity === target.identity ? current : null;
    };
    this.applying = true;
    applyingSources.add(source);
    try {
      this.reloadRequired.delete(source);
      const updates = changes.filter((change) => change.kind === "update").length;
      const confirmed = await this.confirmWrite(
        t("sync.write.title", { count: changes.length, target: target.description }),
        {
          target: target.description,
          updates,
          creations: changes.length - updates,
          rollback: Boolean(this.rollback?.enabled() && isWritableSource(source)),
          ...(this.rollback?.historyRecord ? { historyRollback: true } : {}),
        },
      );
      if (!confirmed) return;
      const activeTarget = currentTarget();
      if (!activeTarget) {
        status.replaceChildren(notice("error", service.changedMessage));
        return;
      }
      if (this.rollback?.enabled() && isWritableSource(source)) {
        const document = this.rollback.build(source, changes, target.description);
        if (document.updates.length || document.creations.length) {
          try {
            this.rollback.save(document);
          } catch {
            // Writing without the safety net would defeat the point, so nothing is written.
            status.replaceChildren(
              notice("error", t("sync.write.nothing"), t("sync.write.rollbackFailed")),
            );
            return;
          }
        }
      }
      status.replaceChildren(notice("info", t("sync.write.applying")));
      let completedLog: ApplyLogEntry[] | undefined;
      try {
        this.beforeWrite?.();
        const result = await activeTarget.apply(changes, (done, total) => {
          status.replaceChildren(notice("info", t("sync.write.progress", { done, total })));
        });
        completedLog = result.log;
        this.logs.set(source, result.log);
        if (!currentTarget()) {
          this.remember(source, changes, result.log, undefined, target.identity);
          return;
        }
        this.saveInventory(result.inventory);
        this.context.loaded.set(source, result.inventory);
        this.remember(source, changes, result.log, undefined, target.identity);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const log = [
          ...(completedLog ?? (error instanceof ApplyReloadError ? error.log : [])),
          { groupId: "", ok: false, message },
        ];
        this.logs.set(source, log);
        // A refresh failure after writes keeps the writes' counts; the extra entry is the error.
        this.remember(source, changes, log, message, target.identity);
        if (!completedLog && !currentTarget()) return;
        if (
          error instanceof ApplyReloadError &&
          this.context.loaded.get(source)?.origin === "api"
        ) {
          // The writes landed but the API snapshot is stale: re-planning from it would repeat
          // creates. Unload it (page map and stored copy) so the service must be reloaded before
          // another Apply. A file snapshot never reaches here and is kept.
          this.context.loaded.delete(source);
          this.reloadRequired.add(source);
          this.context.invalidate?.(source);
        }
      }
      this.context.onApplied();
    } finally {
      applyingSources.delete(source);
      this.applying = false;
    }
  }
}
