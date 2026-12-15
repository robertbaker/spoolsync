import {
  BULK_EDIT_KEYS,
  compareGroup,
  isEmptyEdit,
  mergeBulkEdit,
  openConflicts,
  strictValuesEqual,
  withoutBulkEditKeys,
  type BulkEdit,
  type BulkEditKey,
  type GroupResolution,
} from "../../core/compare";
import type { MatchDecisions, MatchResult, MatchSuggestion, SpoolGroup } from "../../core/match";
import {
  allSpools,
  SOURCE_IDS,
  WRITABLE_SOURCE_IDS,
  type LoadResult,
  type SourceId,
  type ComparableField,
  type WritableSourceId,
} from "../../core/model";
import {
  decideMatch,
  decideMatches,
  ensureResolution,
  findMatchesCached,
  findMatches,
  reconcileBulkEdits,
  reconcileResolutions,
  withResolutionBasis,
} from "../../planner";
import { compareSyncHistory } from "./sync-history-preview";

export const syncHistoryLimit = 50;

function freezeResolution(resolution: GroupResolution): void {
  if (Object.isFrozen(resolution)) return;
  Object.freeze(resolution.values);
  Object.freeze(resolution.createIn);
  Object.freeze(resolution);
}

/** A point in the history: the plan's choices and the answers given to possible matches. */
export interface SyncHistoryEntry {
  label: string;
  resolutions: Map<string, GroupResolution>;
  decisions: MatchDecisions;
  excluded: Set<string>;
  bulkEdits: Map<string, BulkEdit>;
}

export interface SyncHistory {
  undo: SyncHistoryEntry[];
  redo: SyncHistoryEntry[];
}

type HistorySave = "history" | "limited" | "unavailable";

export interface SyncPersistence {
  saveResolutions(resolutions: ReadonlyMap<string, GroupResolution>): void;
  saveMatchDecisions(decisions: MatchDecisions): void;
  saveBulkEdits?(edits: ReadonlyMap<string, BulkEdit>): void;
  history?: {
    scope(inventories: Iterable<LoadResult>): string;
    load(scope: string): SyncHistory | undefined;
    save(scope: string, history: SyncHistory): HistorySave;
  };
}

export class SyncSession {
  match: MatchResult = { groups: [], suggestions: [], problems: [] };
  filter: "all" | "open" | "missing" = "all";
  historySave: HistorySave = "history";
  readonly loaded: Map<SourceId, LoadResult>;
  private decisions: MatchDecisions;
  public resolutions: Map<string, GroupResolution>;
  private readonly persistence: SyncPersistence;
  private edits: Map<string, BulkEdit>;

  constructor(
    loaded: Map<SourceId, LoadResult>,
    decisions: MatchDecisions,
    resolutions: Map<string, GroupResolution>,
    persistence: SyncPersistence,
    edits: Map<string, BulkEdit> = new Map(),
  ) {
    this.loaded = loaded;
    this.decisions = decisions;
    this.resolutions = resolutions;
    this.persistence = persistence;
    this.edits = edits;
  }

  loadedSources() {
    return SOURCE_IDS.filter((source) => this.loaded.has(source));
  }
  writableLoadedSources() {
    return WRITABLE_SOURCE_IDS.filter((source) => this.loaded.has(source));
  }
  missingSources(group: SpoolGroup) {
    return this.writableLoadedSources().filter((source) => !group.members[source]);
  }
  pendingGroupIds() {
    return new Set(this.match.suggestions.flatMap((suggestion) => suggestion.groupIds));
  }
  resolutionFor(group: SpoolGroup) {
    return ensureResolution(this.resolutions, group);
  }

  /**
   * Changes one group's resolution by replacing it with an edited copy. Undo snapshots share
   * resolution objects, so once a checkpoint has been taken an object must never be edited in place
   * (it is frozen then; an in-place edit throws). Call `checkpoint` first, then this.
   */
  updateResolution(group: SpoolGroup, edit: (draft: GroupResolution) => void): void {
    const current = this.resolutionFor(group);
    const draft: GroupResolution = {
      ...current,
      values: { ...current.values },
      createIn: [...current.createIn],
    };
    edit(draft);
    this.resolutions.set(group.id, withResolutionBasis(group, draft));
  }
  persist() {
    this.persistence.saveResolutions(this.resolutions);
    this.persistence.saveBulkEdits?.(this.edits);
  }

  resolveField(group: SpoolGroup, field: ComparableField, index: number, label: string): boolean {
    const option = compareGroup(group).find((item) => item.field === field)?.options[index];
    if (!option && index !== -1) return false;
    const values = this.resolutionFor(group).values;
    if (
      Object.hasOwn(values, field)
        ? option && strictValuesEqual(values[field]!, option.value)
        : !option
    )
      return false;
    this.checkpoint(label);
    this.updateResolution(group, (draft) => {
      if (option) draft.values[field] = option.value;
      else delete draft.values[field];
    });
    this.persist();
    return true;
  }

  setCreation(group: SpoolGroup, source: WritableSourceId, include: boolean, label: string): void {
    if (!this.missingSources(group).includes(source)) return;
    const current = this.resolutionFor(group).createIn;
    if (current.includes(source) === include) return;
    this.checkpoint(label);
    this.updateResolution(group, (draft) => {
      draft.createIn = include ? [...current, source] : current.filter((item) => item !== source);
    });
    this.persist();
  }

  recompute(): void {
    this.refreshHistoryScope();
    const spools = allSpools(this.loaded.values());
    // The match is by far the slowest part of a redraw and depends only on the records and the
    // answers, so plan-only changes reuse it. The result is shared with the page's chart, which
    // would otherwise match again after every answer, so it must not be edited.
    this.match = findMatchesCached(spools, this.decisions);
    // Keep choices when a group gains a member after a match or remote creation.
    this.resolutions = reconcileResolutions(this.match.groups, this.resolutions);
    this.edits = reconcileBulkEdits(this.match.groups, this.edits);
    const groupIds = new Set(this.match.groups.map((group) => group.id));
    this.selectedIds = new Set([...this.selectedIds].filter((id) => groupIds.has(id)));
    this.persist();
  }

  decide(
    suggestion: MatchSuggestion,
    same: boolean,
    label = same ? "confirming a match" : "rejecting a match",
  ): void {
    const decisions = decideMatch(this.decisions, suggestion, same);
    if (decisions === this.decisions) return;
    this.checkpoint(label);
    this.decisions = decisions;
    this.persistence.saveMatchDecisions(this.decisions);
  }

  /**
   * Planned changes the visitor left out of the plan (see `changeParts`). Part of the undo history,
   * but kept only for this visit: a reload starts with every change included.
   */
  private excludedKeys = new Set<string>();

  excluded(): ReadonlySet<string> {
    return this.excludedKeys;
  }

  /** Includes or leaves out one planned change; returns whether anything changed. */
  setExcluded(key: string, exclude: boolean, label: string): boolean {
    return this.setExclusions([key], exclude, label);
  }

  setExclusions(keys: readonly string[], exclude: boolean, label: string): boolean {
    if (!keys.some((key) => this.excludedKeys.has(key) !== exclude)) return false;
    this.checkpoint(label);
    for (const key of keys) {
      if (exclude) this.excludedKeys.add(key);
      else this.excludedKeys.delete(key);
    }
    return true;
  }

  /** Includes every change again. Call it inside a checkpoint of its own. */
  clearExclusions(): void {
    this.excludedKeys.clear();
  }

  /** Groups ticked in the Differences list; kept only for this visit and not part of the undo. */
  private selectedIds = new Set<string>();

  selected(): ReadonlySet<string> {
    return this.selectedIds;
  }

  setSelected(ids: Iterable<string>, on: boolean): void {
    for (const id of ids) {
      if (on) this.selectedIds.add(id);
      else this.selectedIds.delete(id);
    }
  }

  /** Planned bulk edits by group id; they feed the plan beside the resolutions. */
  bulkEdits(): ReadonlyMap<string, BulkEdit> {
    return this.edits;
  }

  /** Lays an edit over each group's current one. Returns how many groups were changed. */
  applyBulkEdit(groupIds: readonly string[], patch: BulkEdit, label: string): number {
    const known = new Set(this.match.groups.map((group) => group.id));
    const targets = groupIds.filter((id) => known.has(id));
    const next = new Map(this.edits);
    for (const id of targets) {
      const merged = mergeBulkEdit(next.get(id), patch);
      if (merged) next.set(id, merged);
    }
    // Only the targeted groups can differ, so compare just those instead of serializing every edit.
    const changed = [...new Set(targets)].some((id) => {
      const after = next.get(id);
      const before = this.edits.get(id);
      return after !== before && JSON.stringify(after) !== JSON.stringify(before);
    });
    if (!changed) return 0;
    this.checkpoint(label);
    this.edits = next;
    this.persist();
    return targets.length;
  }

  /** Removes the named parts of the edits on these groups (all parts when none are named). */
  clearBulkEdit(
    groupIds: readonly string[],
    keys: readonly BulkEditKey[] = BULK_EDIT_KEYS,
    label = "clearing bulk edits",
  ): number {
    const next = new Map(this.edits);
    let cleared = 0;
    for (const id of groupIds) {
      const before = next.get(id);
      if (!before) continue;
      const after = withoutBulkEditKeys(before, keys);
      if (JSON.stringify(after) === JSON.stringify(before)) continue;
      if (after && !isEmptyEdit(after)) next.set(id, after);
      else next.delete(id);
      cleared++;
    }
    if (!cleared) return 0;
    this.checkpoint(label);
    this.edits = next;
    this.persist();
    return cleared;
  }

  private undoStack: SyncHistoryEntry[] = [];
  private redoStack: SyncHistoryEntry[] = [];
  private historyScope?: string;

  private refreshHistoryScope(): void {
    const history = this.persistence.history;
    if (!history) return;
    const scope = history.scope(this.loaded.values());
    if (scope === this.historyScope) return;
    const saved = history.load(scope);
    this.historyScope = scope;
    this.undoStack = saved?.undo ?? [];
    this.redoStack = saved?.redo ?? [];
    this.historySave = "history";
  }

  private saveHistory(): void {
    const history = this.persistence.history;
    if (history && this.historyScope !== undefined) {
      this.historySave = history.save(this.historyScope, {
        undo: this.undoStack,
        redo: this.redoStack,
      });
    }
  }

  /**
   * Remembers the current choices before a change, so the change can be undone. Call it just before
   * mutating `resolutions`. A new change drops anything that could have been redone.
   */
  checkpoint(label: string): void {
    this.refreshHistoryScope();
    this.undoStack.push(this.snapshot(label));
    if (this.undoStack.length > syncHistoryLimit) this.undoStack.shift();
    this.redoStack = [];
    this.saveHistory();
  }

  /**
   * A snapshot copies the containers but shares the objects inside them: resolutions are frozen
   * (see `updateResolution`), and decisions and bulk edits are only ever replaced, never edited.
   * That makes a checkpoint cost the size of the map, not a deep copy of every choice.
   */
  private snapshot(label: string): SyncHistoryEntry {
    for (const resolution of this.resolutions.values()) freezeResolution(resolution);
    return {
      label,
      resolutions: new Map(this.resolutions),
      decisions: this.decisions,
      excluded: new Set(this.excludedKeys),
      bulkEdits: new Map(this.edits),
    };
  }

  /** Puts back a snapshot's choices and match answers, saving both. */
  private restore(entry: SyncHistoryEntry): void {
    this.resolutions = new Map(entry.resolutions);
    this.decisions = entry.decisions;
    this.excludedKeys = new Set(entry.excluded);
    this.edits = new Map(entry.bulkEdits);
    this.persist();
    this.persistence.saveMatchDecisions(this.decisions);
  }

  /** What undoing would reverse, or `null` when there is nothing to undo. */
  undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  historyTimeline() {
    const labels = [
      ...this.undoStack.map(({ label }) => label),
      ...this.redoStack.toReversed().map(({ label }) => label),
    ];
    return ["", ...labels].map((label, position) => ({
      label,
      position,
      current: position === this.undoStack.length,
    }));
  }

  previewHistory(position: number) {
    if (position === this.undoStack.length) return undefined;
    return this.compareHistory(this.undoStack.length, position);
  }

  /** Compares the selected snapshots without moving the history cursor. */
  compareHistory(firstPosition: number, secondPosition: number) {
    const first = this.historyEntryAt(firstPosition);
    const second = this.historyEntryAt(secondPosition);
    if (!first || !second) return;
    if (firstPosition === secondPosition) return [];
    const spools = allSpools(this.loaded.values());
    const groupsFor = (decisions: MatchDecisions) =>
      decisions === this.decisions ? this.match.groups : findMatches(spools, decisions).groups;
    const firstGroups = groupsFor(first.decisions);
    const groups =
      first.decisions === second.decisions
        ? firstGroups
        : [...firstGroups, ...groupsFor(second.decisions)];
    return compareSyncHistory(first, second, spools, groups);
  }

  private historyEntryAt(position: number): SyncHistoryEntry | undefined {
    if (!Number.isInteger(position) || position < 0) return;
    const current = this.undoStack.length;
    if (position < current) return this.undoStack[position];
    if (position > current) return this.redoStack.at(current - position);
    return {
      label: "",
      resolutions: this.resolutions,
      decisions: this.decisions,
      excluded: this.excludedKeys,
      bulkEdits: this.edits,
    };
  }

  /** Move the history cursor and restore a single snapshot. The intervening steps stay redoable. */
  restoreHistoryPosition(position: number): boolean {
    this.refreshHistoryScope();
    const current = this.undoStack.length;
    if (
      !Number.isInteger(position) ||
      position < 0 ||
      position > current + this.redoStack.length ||
      position === current
    )
      return false;
    const [from, to] =
      position < current ? [this.undoStack, this.redoStack] : [this.redoStack, this.undoStack];
    let state = this.snapshot("");
    for (let step = 0; step < Math.abs(position - current); step++) {
      const next = from.pop()!;
      to.push({ ...state, label: next.label });
      state = next;
    }
    this.restore(state);
    this.recompute();
    this.saveHistory();
    return true;
  }

  /** Restores the choices from before the last change. Returns its label, or `null` if none. */
  undo(): string | null {
    this.refreshHistoryScope();
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push(this.snapshot(entry.label));
    this.restore(entry);
    this.saveHistory();
    return entry.label;
  }

  redo(): string | null {
    this.refreshHistoryScope();
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push(this.snapshot(entry.label));
    this.restore(entry);
    this.saveHistory();
    return entry.label;
  }

  matchDecisions(): MatchDecisions {
    return this.decisions;
  }

  /** How many possible matches the visitor has answered, saved across visits. */
  decisionCounts(): { same: number; different: number } {
    return { same: this.decisions.confirmed.length, different: this.decisions.rejected.length };
  }

  /** Forgets every saved match answer so those pairs are suggested again. */
  resetDecisions(): number {
    const { same, different } = this.decisionCounts();
    if (same + different > 0) this.checkpoint("resetting match answers");
    this.decisions = { confirmed: [], rejected: [] };
    this.persistence.saveMatchDecisions(this.decisions);
    return same + different;
  }

  /** Answers every currently suggested pair the same way; the match is recomputed once afterwards. */
  decideAll(same: boolean): number {
    const suggestions = [...this.match.suggestions];
    if (suggestions.length)
      this.checkpoint(
        `${same ? "confirming" : "rejecting"} ${suggestions.length} ${suggestions.length === 1 ? "match" : "matches"}`,
      );
    this.decisions = decideMatches(this.decisions, suggestions, same);
    this.persistence.saveMatchDecisions(this.decisions);
    return suggestions.length;
  }

  visibleGroups(filter = this.filter): SpoolGroup[] {
    return this.match.groups.filter((group) => {
      if (filter === "open") return openConflicts(group, this.resolutionFor(group)).length > 0;
      if (filter === "missing") return this.missingSources(group).length > 0;
      return true;
    });
  }
}
