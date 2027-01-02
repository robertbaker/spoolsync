import { syncHistoryLimit, type SyncHistory, type SyncHistoryEntry } from "./sync-history";

/** Keeps the undo and redo stacks in the order used by persisted history. */
export class SyncHistoryCursor {
  private undoStack: SyncHistoryEntry[] = [];
  private redoStack: SyncHistoryEntry[] = [];

  load(history: SyncHistory | undefined): void {
    this.undoStack = history?.undo ?? [];
    this.redoStack = history?.redo ?? [];
  }

  history(): SyncHistory {
    return { undo: this.undoStack, redo: this.redoStack };
  }

  get position(): number {
    return this.undoStack.length;
  }

  undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  checkpoint(entry: SyncHistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > syncHistoryLimit) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(snapshot: (label: string) => SyncHistoryEntry): SyncHistoryEntry | undefined {
    const entry = this.undoStack.pop();
    if (entry) this.redoStack.push(snapshot(entry.label));
    return entry;
  }

  redo(snapshot: (label: string) => SyncHistoryEntry): SyncHistoryEntry | undefined {
    const entry = this.redoStack.pop();
    if (entry) this.undoStack.push(snapshot(entry.label));
    return entry;
  }

  timeline() {
    const labels = [
      ...this.undoStack.map(({ label }) => label),
      ...this.redoStack.toReversed().map(({ label }) => label),
    ];
    return ["", ...labels].map((label, position) => ({
      label,
      position,
      current: position === this.position,
    }));
  }

  entryAt(position: number, current: () => SyncHistoryEntry): SyncHistoryEntry | undefined {
    if (!Number.isInteger(position) || position < 0) return;
    if (position < this.position) return this.undoStack[position];
    if (position > this.position) return this.redoStack.at(this.position - position);
    return current();
  }

  move(
    position: number,
    snapshot: (label: string) => SyncHistoryEntry,
  ): SyncHistoryEntry | undefined {
    const current = this.position;
    if (
      !Number.isInteger(position) ||
      position < 0 ||
      position > current + this.redoStack.length ||
      position === current
    )
      return;
    const [from, to] =
      position < current ? [this.undoStack, this.redoStack] : [this.redoStack, this.undoStack];
    let state = snapshot("");
    for (let step = 0; step < Math.abs(position - current); step++) {
      const next = from.pop()!;
      to.push({ ...state, label: next.label });
      state = next;
    }
    return state;
  }
}
