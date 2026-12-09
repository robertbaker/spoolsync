import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
import {
  HEALTH_CORRECTION_FIELDS,
  healthCorrectionCandidates,
  spoolKey,
  type CorrectableHealthIssue,
  type HealthCorrection,
} from "@spoolsync/core/workflow";

export interface StagedHealthFix extends HealthCorrection {
  id: number;
}

export type HistoryDirection = "undo" | "redo";

export interface HealthBatchSnapshot {
  fixes: readonly StagedHealthFix[];
  canUndo: boolean;
  canRedo: boolean;
  announcement: string;
}

export function healthFixOptions(
  inventories: readonly LoadResult[],
): ReadonlyMap<CorrectableHealthIssue, CommonSpool[]> {
  const issues = Object.keys(HEALTH_CORRECTION_FIELDS) as CorrectableHealthIssue[];
  return new Map(
    issues.flatMap((issue) => {
      const candidates = healthCorrectionCandidates(inventories, issue);
      return candidates.length ? [[issue, candidates] as const] : [];
    }),
  );
}

type BatchStep = {
  fixes: readonly StagedHealthFix[];
  action: string;
};

export class HealthBatch {
  #fixes: readonly StagedHealthFix[] = [];
  #undo: BatchStep[] = [];
  #redo: BatchStep[] = [];
  #nextId = 1;
  #announcement = "";

  get snapshot(): HealthBatchSnapshot {
    return {
      fixes: this.#fixes,
      canUndo: this.#undo.length > 0,
      canRedo: this.#redo.length > 0,
      announcement: this.#announcement,
    };
  }

  stage(correction: HealthCorrection, editingId: number | null): boolean {
    const assigned = stagedAssignments(this.#fixes, correction.issue, editingId);
    const spoolKeys = new Set(correction.spoolKeys);
    if (!spoolKeys.size || [...spoolKeys].some((key) => assigned.has(key))) return false;
    if (editingId === null) {
      this.#record(
        [...this.#fixes, { ...correction, spoolKeys, id: this.#nextId++ }],
        "adding a fix",
      );
      return true;
    }
    if (!this.#fixes.some((fix) => fix.id === editingId && fix.issue === correction.issue))
      return false;
    this.#record(
      this.#fixes.map((fix) =>
        fix.id === editingId ? { ...correction, spoolKeys, id: fix.id } : fix,
      ),
      "editing a fix",
    );
    return true;
  }

  remove(id: number): void {
    const remaining = this.#fixes.filter((fix) => fix.id !== id);
    if (remaining.length < this.#fixes.length) this.#record(remaining, "removing a fix");
  }

  restore(direction: HistoryDirection): void {
    const [from, to] = direction === "undo" ? [this.#undo, this.#redo] : [this.#redo, this.#undo];
    const step = from.pop();
    if (!step) return;
    to.push({ fixes: this.#fixes, action: step.action });
    this.#fixes = step.fixes;
    this.#announcement = `${direction === "undo" ? "Undid" : "Redid"} ${step.action}.`;
  }

  reconcile(inventories: readonly LoadResult[]): void {
    const issues = new Set(this.#fixes.map((fix) => fix.issue));
    const eligibleByIssue = new Map(
      [...issues].map(
        (issue) =>
          [issue, new Set(healthCorrectionCandidates(inventories, issue).map(spoolKey))] as const,
      ),
    );
    this.#fixes = this.#fixes.flatMap((fix) => {
      const eligible = eligibleByIssue.get(fix.issue);
      const spoolKeys = eligible ? fix.spoolKeys.intersection(eligible) : new Set<string>();
      return spoolKeys.size ? [{ ...fix, spoolKeys }] : [];
    });
    this.#undo = [];
    this.#redo = [];
    this.#announcement = "";
  }

  #record(next: readonly StagedHealthFix[], action: string): void {
    this.#undo.push({ fixes: this.#fixes, action });
    if (this.#undo.length > 30) this.#undo.shift();
    this.#redo = [];
    this.#fixes = next;
    this.#announcement = "";
  }
}

export function stagedAssignments(
  batch: readonly StagedHealthFix[],
  issue: CorrectableHealthIssue,
  editingId: number | null,
): Map<string, StagedHealthFix> {
  const field = HEALTH_CORRECTION_FIELDS[issue];
  const assignments = new Map<string, StagedHealthFix>();
  for (const fix of batch) {
    if (fix.id === editingId || HEALTH_CORRECTION_FIELDS[fix.issue] !== field) continue;
    for (const key of fix.spoolKeys) assignments.set(key, fix);
  }
  return assignments;
}
