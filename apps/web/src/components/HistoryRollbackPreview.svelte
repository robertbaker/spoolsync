<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { changeParts, FIELD_LABELS } from "@spoolsync/core/core/compare";
  import { formatHistoryTime } from "~/lib/browser/storage/sync-history";
  import { confirmDialog } from "~/scripts/confirm-dialog";
  import type { SyncSession } from "~/scripts/sync/session";
  import {
    changeRollbackSelection, latestRollbackFailures, newRollbackSelection,
    prepareRollbackRetry, restoreRollbackSelection, rollbackSelectionConflicts,
    selectedRollbackChanges, verifyRollbackAttempt, type RollbackReview, type RollbackSelectionState,
    type SelectionDirection,
  } from "@spoolsync/core/workflow";
  import { executeHistoryRollback, loadHistoryRollbackPreview, type HistoryRollback } from "../lib/history-rollback";
  import { readRollbackSelection, saveRollbackSelection } from "../lib/rollback-selection-history";
  import { describeRollbackAttempt, rollbackConfirmationDetails } from "../lib/rollback-presentation";
  import { describeSelectionRestore } from "../lib/selection-presentation";
  import { readRollbackReport, saveRollbackAttempt, type RollbackAttempt, type RollbackReport } from "../lib/rollback-report-storage";
  import RollbackSelection from "./RollbackSelection.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import RollbackResults from "./RollbackResults.svelte";
  import RollbackAttemptComparison from "./RollbackAttemptComparison.svelte";
  import RollbackReportDownload from "./RollbackReportDownload.svelte";
  import ToggleButton from "./ToggleButton.svelte";

  let { rollback, session, initialReport, onApplied, onReportSaved, onClose }: {
    rollback: HistoryRollback;
    session: SyncSession;
    initialReport?: RollbackReport;
    onApplied: () => void;
    onReportSaved: () => void;
    onClose: () => void;
  } = $props();

  let preview = $state.raw<RollbackReview>();
  let retryReview = $state.raw<{
    checked: RollbackReview;
    retry: ReturnType<typeof prepareRollbackRetry>;
    selection: RollbackSelectionState;
    draftId: string;
  }>();
  let selectionState = $state.raw<RollbackSelectionState>();
  const activeSelection = $derived(retryReview?.selection ?? selectionState);
  const selected = $derived(activeSelection?.selected);
  const reviewableChanges = $derived(retryReview?.retry.changes ?? preview?.plan.changes ?? []);
  const reviewableCount = $derived(reviewableChanges.reduce((count, change) => count + change.changes.length, 0));
  const selectedChanges = $derived(selected ? selectedRollbackChanges(reviewableChanges, selected) : []);
  const selectedFieldCount = $derived(selectedChanges.reduce((count, change) => count + change.changes.length, 0));
  const conflicts = $derived(rollbackSelectionConflicts(selectedChanges));
  const ineligibleRetryRows = $derived(retryReview?.retry.results.filter(({ status }) => status === "skipped") ?? []);
  const saved = untrack(() => initialReport);
  let busy = $state(!saved);
  let message = $state("");
  let selectionMessage = $state("");
  let selectionStorage = $state<ReturnType<typeof saveRollbackSelection>>("history");
  let attempts = $state.raw<readonly RollbackAttempt[]>(saved?.attempts ?? []);
  let viewedId = $state<string>();
  let comparing = $state(false);
  const latestAttempt = $derived(attempts.at(-1));
  const viewedAttempt = $derived(attempts.find(({ id }) => id === viewedId) ?? latestAttempt);
  let reportSaved = $state(true);
  const finished = $derived(Boolean(viewedAttempt));
  const isLatest = $derived(viewedAttempt?.id === latestAttempt?.id);
  const failed = $derived(latestRollbackFailures(attempts));
  const canReviewRetry = $derived(!comparing && isLatest && !latestAttempt?.pending && failed.length > 0);
  const hasUnverified = $derived(!comparing && isLatest && viewedAttempt?.outcomes.some(({ status }) => status === "unverified"));
  let statusArea = $state<HTMLDivElement>();
  let heading = $state<HTMLHeadingElement>();
  let retryHeading = $state<HTMLHeadingElement>();
  let resultPanel = $state<HTMLDivElement>();
  let disposed = false;

  onMount(() => {
    if (saved) {
      resultPanel?.querySelector("h4")?.focus();
      if (latestAttempt?.pending) void checkResults(true);
    } else {
      heading?.focus();
      void refresh();
    }
    return () => { disposed = true; };
  });

  function select(keys: readonly string[], include: boolean): void {
    if (busy || (finished && !retryReview) || !activeSelection) return;
    const next = changeRollbackSelection(activeSelection, keys, include);
    if (next === activeSelection) return;
    updateSelection(next);
    selectionMessage = "";
  }

  function updateSelection(next: RollbackSelectionState): void {
    if (retryReview) {
      retryReview = { ...retryReview, selection: next };
      selectionStorage = saveRollbackSelection(retryReview.draftId, next);
      return;
    }
    selectionState = next;
    selectionStorage = saveRollbackSelection(rollback.id, next);
  }

  function restoreSelection(direction: SelectionDirection): boolean {
    if (busy || (finished && !retryReview) || !activeSelection) return false;
    const result = restoreRollbackSelection(activeSelection, direction);
    if (!result) return false;
    updateSelection(result.state);
    selectionMessage = describeSelectionRestore(direction, result.step);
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

  async function reviewRetry(): Promise<void> {
    if (!canReviewRetry || !viewedAttempt || busy) return;
    const draftId = JSON.stringify([rollback.id, viewedAttempt.id]);
    const failures = failed;
    busy = true;
    message = "Checking failed fields in Spoolman…";
    try {
      const fresh = await loadHistoryRollbackPreview(rollback);
      if (disposed) return;
      const retry = prepareRollbackRetry(failures, fresh.plan);
      retryReview = {
        checked: fresh,
        retry,
        draftId,
        selection: readRollbackSelection(draftId) ?? newRollbackSelection(retry.selected),
      };
      selectionMessage = "";
      selectionStorage = "history";
      message = retry.selected.size ? "" : "No failed fields are still eligible for restore.";
      await tick();
      retryHeading?.focus();
    } catch (error) {
      message = error instanceof Error ? error.message : "Could not check the failed fields.";
    } finally {
      busy = false;
    }
  }

  async function restoreRetry(): Promise<void> {
    if (!retryReview || !selected || !selectedFieldCount || conflicts.length || busy) return;
    const { checked, retry } = retryReview;
    await runRestore(checked, selected.intersection(retry.selected), true);
  }

  async function closeRetry(): Promise<void> {
    retryReview = undefined;
    message = "";
    await tick();
    resultPanel?.querySelector("h4")?.focus();
  }

  async function checkResults(automatic = false): Promise<void> {
    if (!viewedAttempt || !hasUnverified || busy) return;
    const attempt = viewedAttempt;
    busy = true;
    message = "Checking restore results in Spoolman…";
    try {
      const fresh = await loadHistoryRollbackPreview(rollback);
      if (disposed) return;
      const stored = readRollbackReport(rollback.id)?.report;
      const savedAttempt = stored?.attempts.find(({ id }) => id === attempt.id);
      if (attempt.pending && stored && savedAttempt && !savedAttempt.pending) {
        attempts = stored.attempts;
        message = "";
        return;
      }
      recordAttempt(verifyRollbackAttempt(attempt, fresh.inventory, new Date().toISOString(), automatic));
      message = "";
    } catch (error) {
      message = error instanceof Error ? error.message : "Could not check the restore results.";
    } finally {
      busy = false;
    }
  }

  function recordAttempt(attempt: RollbackAttempt): void {
    const next = attempts.some(({ id }) => id === attempt.id)
      ? attempts.map((item) => item.id === attempt.id ? attempt : item)
      : [...attempts, attempt];
    reportSaved = saveRollbackAttempt(rollback, attempt);
    attempts = reportSaved ? readRollbackReport(rollback.id)?.report.attempts ?? next : next;
    viewedId = attempt.id;
    if (reportSaved) onReportSaved();
  }

  async function runRestore(reviewed: RollbackReview, selection: ReadonlySet<string>, retry = false): Promise<void> {
    if (!statusArea) return;
    const status = statusArea;
    busy = true;
    message = "";
    try {
      const result = await executeHistoryRollback(rollback, reviewed, selection, {
        session,
        status,
        onApplied,
        isActive: () => !disposed,
        record(attempt) {
          if (attempt.pending) retryReview = undefined;
          recordAttempt(attempt);
        },
        confirm: (details, changes) => {
          const fieldCount = changes.reduce((count, change) => count + change.changes.length, 0);
          const spoolCount = changes.length;
          return confirmDialog({
            title: "Restore these values in Spoolman?",
            body: [
              `${fieldCount} ${fieldCount === 1 ? "field" : "fields"} will be restored on ${spoolCount} ${spoolCount === 1 ? "spool" : "spools"} at ${details.target}.`,
              ...(details.rollback ? ["A rollback file will be downloaded before the restore."] : []),
            ],
            details: rollbackConfirmationDetails(changes),
            confirmLabel: "Restore values",
            tone: "danger",
          });
        },
      }, retry ? failed : undefined);

      if (result.kind === "changed") {
        if (retryReview) {
          const fresh = result.review;
          retryReview = { ...retryReview, checked: fresh, retry: prepareRollbackRetry(failed, fresh.plan) };
        } else {
          preview = result.review;
        }
        message = retry
          ? "Spoolman changed while you were reviewing. Check the updated retry preview before confirming again."
          : "Spoolman changed while you were reviewing. Check the updated preview before confirming again.";
      } else if (result.kind === "recheck-failed") {
        if (!retryReview) preview = undefined;
        message = result.error instanceof Error ? result.error.message : "Could not recheck the rollback.";
      } else if (result.kind === "blocked") {
        message = "The failed weight fields cannot be restored together safely.";
      } else if (result.kind === "completed") {
        if (!retry && result.succeeded) updateSelection(newRollbackSelection(selection));
        status.replaceChildren();
        await tick();
        resultPanel?.querySelector("h4")?.focus();
      }
    } finally {
      busy = false;
    }
  }
</script>

<section class="rollback-preview" aria-labelledby="rollback-preview-heading">
  <h3 id="rollback-preview-heading" tabindex="-1" bind:this={heading}>{saved ? "Rollback results" : "Rollback preview"}</h3>
  <p role="status">{message}</p>
  {#if viewedAttempt && !retryReview}
    {#if !reportSaved}
      <p role="status">The browser couldn’t save the latest rollback results. Keep this view open to retain them.</p>
    {/if}
    <div class="button-row">
      {#if attempts.length > 1}
        <ToggleButton label="Compare attempts" pressed={comparing} disabled={busy}
          onclick={() => comparing = !comparing} />
      {/if}
      <RollbackReportDownload rollbackId={rollback.id} {attempts} />
    </div>
    {#if comparing}
      <RollbackAttemptComparison {attempts} currentId={viewedAttempt.id} />
    {:else}
      <label class="attempt-picker">
        Rollback attempt
        <select value={viewedAttempt.id} onchange={(event) => viewedId = event.currentTarget.value} disabled={busy}>
          {#each attempts.toReversed() as attempt, index (attempt.id)}
            <option value={attempt.id}>{describeRollbackAttempt(attempt, attempts.length - index)}</option>
          {/each}
        </select>
      </label>
      <p class="report-time">Last checked <time datetime={viewedAttempt.updatedAt}>{formatHistoryTime(viewedAttempt.updatedAt)}</time></p>
      {#if viewedAttempt.pending}
        <p class="report-time">SpoolSync saved this attempt before the write. Check results again to verify any fields that are still unverified.</p>
      {/if}
      {#if !isLatest}<p class="report-time">Select the latest attempt to retry failed fields.</p>{/if}
      <div class="result-panel" bind:this={resultPanel}>
        <RollbackResults outcomes={viewedAttempt.outcomes} messages={viewedAttempt.messages} />
      </div>
    {/if}
  {:else if selected && (retryReview || preview)}
    {#if retryReview}<h4 tabindex="-1" bind:this={retryHeading}>Choose fields to retry</h4>{/if}
    {#if reviewableCount || !retryReview}
      <p role="status">{selectedFieldCount} of {reviewableCount} fields selected across {selectedChanges.length} {selectedChanges.length === 1 ? "spool" : "spools"}.</p>
    {/if}
    {#if selectionStorage === "selection"}
      <p role="status">Your selections are saved. Keep this preview open to retain undo and redo.</p>
    {:else if selectionStorage === "unavailable"}
      <p role="status">The browser couldn’t save your latest selections. Keep this preview open to retain them.</p>
    {/if}
    {#if reviewableCount}
      <RollbackSelection
        changes={reviewableChanges}
        {selected}
        disabled={busy}
        canUndo={Boolean(activeSelection?.undo.length)}
        canRedo={Boolean(activeSelection?.redo.length)}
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
    {#if retryReview && ineligibleRetryRows.length}
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger class="rollback-trigger">{ineligibleRetryRows.length} {ineligibleRetryRows.length === 1 ? "field" : "fields"} unavailable to retry</Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>
            {#each ineligibleRetryRows as row (JSON.stringify([row.sourceId, row.field]))}
              <li>{row.label} · #{row.sourceId} · {FIELD_LABELS[row.field]}. {row.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if !retryReview && preview?.plan.skipped.length}
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger class="rollback-trigger">{preview.plan.skipped.length} skipped</Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>
            {#each preview.plan.skipped as skip}
              <li>{skip.label}{skip.field ? ` · ${FIELD_LABELS[skip.field]}` : ""} {skip.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if !retryReview && preview?.plan.creations.length}
      <Collapsible.Root>
        <Collapsible.Trigger class="rollback-trigger">{preview.plan.creations.length} new spools kept</Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>{#each preview.plan.creations as creation}<li>{creation.label}</li>{/each}</ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
  {/if}
  <div bind:this={statusArea} aria-live="polite"></div>
  <div class="button-row">
    {#if retryReview}
      {#if reviewableCount}
        <ButtonRoot class="button" disabled={busy || !selectedFieldCount || conflicts.length > 0} onclick={restoreRetry}>Review and confirm retry</ButtonRoot>
      {/if}
      <ButtonRoot class="button secondary" disabled={busy} onclick={closeRetry}>Back to results</ButtonRoot>
    {:else}
      {#if canReviewRetry}
        <ButtonRoot class="button" disabled={busy} onclick={reviewRetry}>Retry failed fields</ButtonRoot>
      {/if}
      {#if hasUnverified}
        <ButtonRoot class="button secondary" disabled={busy} onclick={() => checkResults()}>Check results again</ButtonRoot>
      {/if}
    {/if}
    {#if !finished && preview?.plan.fields}
      <ButtonRoot class="button" disabled={busy || !selectedFieldCount || conflicts.length > 0} onclick={restore}>Review and confirm restore</ButtonRoot>
    {:else if !finished && !preview && !busy}
      <ButtonRoot class="button secondary" onclick={refresh}>Retry preview</ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary" disabled={busy} onclick={onClose}>Close preview</ButtonRoot>
  </div>
</section>

<style>
  .rollback-preview { display: grid; gap: 8px; margin-block: 8px; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper); }
  .rollback-preview h3, .rollback-preview p { margin: 0; }
  .rollback-preview h4 { margin-block: 4px; font-weight: 650; }
  .result-panel { display: grid; gap: 8px; }
  .report-time { color: var(--muted); font-size: 13px; }
  .attempt-picker { display: grid; gap: 4px; max-inline-size: 26rem; font-size: 13px; font-weight: 650; }
  .attempt-picker select { min-block-size: 42px; min-inline-size: 0; padding-inline: 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
  :global(.rollback-trigger) { display: inline-flex; align-items: center; min-block-size: 36px; border: 0; background: transparent; padding: 0; color: var(--accent-text); cursor: pointer; font: inherit; font-weight: 650; }
</style>
