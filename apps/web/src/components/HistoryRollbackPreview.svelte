<script lang="ts">
  import { onMount, tick } from "svelte";
  import { changeParts, FIELD_LABELS, type PlannedUpdate } from "@spoolsync/core/core/compare";
  import type { ApplyLogEntry } from "@spoolsync/core/core/model";
  import { confirmDialog } from "~/scripts/confirm-dialog";
  import type { SyncSession } from "~/scripts/sync/session";
  import { createSyncSession } from "../lib/sync-session";
  import { loadHistoryRollbackPreview, rollbackChangesKey, rollbackSelectionConflicts, selectedRollbackChanges, type HistoryRollback } from "../lib/history-rollback";
  import { changeRollbackSelection, newRollbackSelection, readRollbackSelection, restoreRollbackSelection, saveRollbackSelection, type RollbackSelectionState, type SelectionDirection } from "../lib/rollback-selection-history";
  import { rollbackConfirmationDetails } from "../lib/rollback-presentation";
  import { initialRollbackOutcomes, prepareRollbackRetry, verifyRollbackOutcomes, type RollbackOutcome } from "../lib/rollback-outcomes";
  import { createWorkspaceApply } from "../lib/workspace-apply";
  import RollbackSelection from "./RollbackSelection.svelte";
  import RollbackResults from "./RollbackResults.svelte";

  let { rollback, session, onApplied, onClose }: {
    rollback: HistoryRollback;
    session: SyncSession;
    onApplied: () => void;
    onClose: () => void;
  } = $props();

  let preview = $state.raw<Awaited<ReturnType<typeof loadHistoryRollbackPreview>>>();
  let selectionState = $state.raw<RollbackSelectionState>();
  const selected = $derived(selectionState?.selected);
  const selectedChanges = $derived(preview && selected ? selectedRollbackChanges(preview.plan.changes, selected) : []);
  const selectedFieldCount = $derived(selectedChanges.reduce((count, change) => count + change.changes.length, 0));
  const conflicts = $derived(rollbackSelectionConflicts(selectedChanges));
  let busy = $state(true);
  let message = $state("");
  let selectionMessage = $state("");
  let selectionStorage = $state<ReturnType<typeof saveRollbackSelection>>("history");
  let outcomes = $state.raw<readonly RollbackOutcome[]>();
  const finished = $derived(Boolean(outcomes));
  const failedCount = $derived(outcomes?.filter(({ status }) => status === "failed").length ?? 0);
  const hasUnverified = $derived(outcomes?.some(({ status }) => status === "unverified"));
  let lastAttempt: { changes: PlannedUpdate[]; log: ApplyLogEntry[] } | undefined;
  let statusArea = $state<HTMLDivElement>();
  let heading = $state<HTMLHeadingElement>();
  let resultPanel = $state<HTMLDivElement>();
  let results = $state.raw<readonly string[]>([]);
  let disposed = false;

  onMount(() => {
    heading?.focus();
    void refresh();
    return () => { disposed = true; };
  });

  function select(keys: readonly string[], include: boolean): void {
    if (busy || finished || !selectionState) return;
    const next = changeRollbackSelection(selectionState, keys, include);
    if (next === selectionState) return;
    updateSelection(next);
    selectionMessage = "";
  }

  function updateSelection(next: RollbackSelectionState): void {
    selectionState = next;
    selectionStorage = saveRollbackSelection(rollback.id, next);
  }

  function restoreSelection(direction: SelectionDirection): boolean {
    if (busy || finished || !selectionState) return false;
    const result = restoreRollbackSelection(selectionState, direction);
    if (!result) return false;
    updateSelection(result.state);
    selectionMessage = result.message;
    return true;
  }

  async function refresh(): Promise<void> {
    busy = true;
    message = "Checking current values in Spoolman…";
    try {
      preview = await loadHistoryRollbackPreview(rollback);
      selectionState ??= readRollbackSelection(rollback.id)
        ?? newRollbackSelection(preview.plan.changes.flatMap(changeParts).map(({ key }) => key));
      message = "";
    } catch (error) {
      preview = undefined;
      message = error instanceof Error ? error.message : "Could not check current Spoolman values.";
    } finally {
      busy = false;
    }
  }

  async function restore(): Promise<void> {
    if (!preview || !selected || !selectedFieldCount || conflicts.length || !statusArea || busy || finished) return;
    await runRestore(preview, selected);
  }

  async function retryFailed(): Promise<void> {
    if (!outcomes || !failedCount || busy) return;
    busy = true;
    message = "Checking failed fields in Spoolman…";
    try {
      const fresh = await loadHistoryRollbackPreview(rollback);
      if (disposed) return;
      const retry = prepareRollbackRetry(outcomes, fresh.plan);
      outcomes = retry.results;
      if (retry.selected.size) await runRestore(fresh, retry.selected);
      else message = "No failed fields are still eligible for restore.";
    } catch (error) {
      message = error instanceof Error ? error.message : "Could not check the failed fields.";
    } finally {
      busy = false;
    }
  }

  async function checkResults(): Promise<void> {
    if (!outcomes || !lastAttempt || busy) return;
    busy = true;
    message = "Checking restore results in Spoolman…";
    try {
      const fresh = await loadHistoryRollbackPreview(rollback);
      outcomes = verifyRollbackOutcomes(outcomes, lastAttempt.changes, fresh.inventory, lastAttempt.log);
      message = "";
    } catch (error) {
      message = error instanceof Error ? error.message : "Could not check the restore results.";
    } finally {
      busy = false;
    }
  }

  async function runRestore(
    reviewed: Awaited<ReturnType<typeof loadHistoryRollbackPreview>>,
    selection: ReadonlySet<string>,
  ): Promise<void> {
    if (!statusArea) return;
    const changes = selectedRollbackChanges(reviewed.plan.changes, selection);
    if (rollbackSelectionConflicts(changes).length) {
      message = "The failed weight fields cannot be restored together safely.";
      return;
    }
    const fieldCount = changes.reduce((count, change) => count + change.changes.length, 0);
    const spoolCount = changes.length;
    const rollbackSession = createSyncSession(new Map([["spoolman", reviewed.inventory]]));
    const controller = createWorkspaceApply(rollbackSession, () => {
      const inventory = rollbackSession.loaded.get("spoolman");
      if (inventory) session.loaded.set("spoolman", inventory);
      else session.loaded.delete("spoolman");
      session.recompute();
      onApplied();
    }, async (_message, details) => {
      const confirmed = await confirmDialog({
        title: "Restore these values in Spoolman?",
        body: [
          `${fieldCount} ${fieldCount === 1 ? "field" : "fields"} will be restored on ${spoolCount} ${spoolCount === 1 ? "spool" : "spools"} at ${details.target}.`,
          ...(details.rollback ? ["A rollback file will be downloaded before the restore."] : []),
        ],
        details: rollbackConfirmationDetails(changes),
        confirmLabel: "Restore values",
        tone: "danger",
      });
      if (!confirmed) return false;
      try {
        const fresh = await loadHistoryRollbackPreview(rollback);
        if (disposed) return false;
        const freshSelection = selectedRollbackChanges(fresh.plan.changes, selection);
        if (rollbackChangesKey(freshSelection) === rollbackChangesKey(changes) && !rollbackSelectionConflicts(freshSelection).length) {
          changes.splice(0, changes.length, ...freshSelection);
          return true;
        }
        if (outcomes) outcomes = prepareRollbackRetry(outcomes, fresh.plan).results;
        preview = fresh;
        message = "Spoolman changed while you were reviewing. Check the updated preview before confirming again.";
      } catch (error) {
        preview = undefined;
        message = error instanceof Error ? error.message : "Could not recheck the rollback.";
      }
      return false;
    });
    busy = true;
    message = "";
    try {
      const before = rollbackSession.loaded.get("spoolman");
      await controller.run("spoolman", changes, statusArea);
      const log = controller.logs.get("spoolman");
      if (log) {
        if (selected && log.some((entry) => entry.ok)) updateSelection(newRollbackSelection(selected));
        const after = rollbackSession.loaded.get("spoolman");
        lastAttempt = { changes, log };
        outcomes = verifyRollbackOutcomes(
          outcomes ?? initialRollbackOutcomes(rollback.document, reviewed.plan),
          changes,
          after !== before ? after : undefined,
          log,
        );
        results = log.map((entry) => entry.message);
        statusArea.replaceChildren();
        await tick();
        resultPanel?.querySelector("h4")?.focus();
      }
    } finally {
      busy = false;
    }
  }
</script>

<section class="rollback-preview" aria-labelledby="rollback-preview-heading">
  <h3 id="rollback-preview-heading" tabindex="-1" bind:this={heading}>Rollback preview</h3>
  <p role="status">{message}</p>
  {#if outcomes}
    <div class="result-panel" bind:this={resultPanel}>
      <RollbackResults {outcomes} messages={results} />
    </div>
  {:else if preview && selected}
    <p role="status">{selectedFieldCount} of {preview.plan.fields} fields selected across {selectedChanges.length} {selectedChanges.length === 1 ? "spool" : "spools"}.</p>
    {#if selectionStorage === "selection"}
      <p role="status">Your selections are saved. Keep this preview open to retain undo and redo.</p>
    {:else if selectionStorage === "unavailable"}
      <p role="status">The browser couldn’t save your latest selections. Keep this preview open to retain them.</p>
    {/if}
    {#if preview.plan.fields}
      <RollbackSelection
        changes={preview.plan.changes}
        {selected}
        disabled={busy}
        canUndo={Boolean(selectionState?.undo.length)}
        canRedo={Boolean(selectionState?.redo.length)}
        {selectionMessage}
        onSelect={select}
        onRestoreSelection={restoreSelection}
      />
    {/if}
    {#if conflicts.length}
      <ul role="status">
        {#each conflicts as conflict (conflict.sourceId)}
          <li>Spool #{conflict.sourceId} · {conflict.reason}</li>
        {/each}
      </ul>
    {/if}
    {#if preview.plan.skipped.length}
      <details open>
        <summary>{preview.plan.skipped.length} skipped</summary>
        <ul>
          {#each preview.plan.skipped as skip}
            <li>{skip.label}{skip.field ? ` · ${FIELD_LABELS[skip.field]}` : ""} {skip.reason}</li>
          {/each}
        </ul>
      </details>
    {/if}
    {#if preview.plan.creations.length}
      <details>
        <summary>{preview.plan.creations.length} new spools kept</summary>
        <ul>{#each preview.plan.creations as creation}<li>{creation.label}</li>{/each}</ul>
      </details>
    {/if}
  {/if}
  <div bind:this={statusArea} aria-live="polite"></div>
  <div class="button-row">
    {#if failedCount}
      <button class="button" type="button" disabled={busy} onclick={retryFailed}>Retry failed fields</button>
    {/if}
    {#if hasUnverified}
      <button class="button secondary" type="button" disabled={busy} onclick={checkResults}>Check results again</button>
    {/if}
    {#if !finished && preview?.plan.fields}
      <button class="button" type="button" disabled={busy || !selectedFieldCount || conflicts.length > 0} onclick={restore}>Review and confirm restore</button>
    {:else if !finished && !preview && !busy}
      <button class="button secondary" type="button" onclick={refresh}>Retry preview</button>
    {/if}
    <button class="button secondary" type="button" disabled={busy} onclick={onClose}>Close preview</button>
  </div>
</section>

<style>
  .rollback-preview { display: grid; gap: 8px; margin-block: 8px; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper); }
  .rollback-preview h3, .rollback-preview p { margin: 0; }
  .result-panel { display: grid; gap: 8px; }
  details summary { cursor: pointer; }
</style>
