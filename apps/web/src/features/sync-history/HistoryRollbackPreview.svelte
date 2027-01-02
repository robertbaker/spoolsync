<script lang="ts">
  import { changeParts } from "@spoolsync/core/core/compare";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import {
    changeRollbackSelection,
    latestRollbackFailures,
    newRollbackSelection,
    prepareRollbackRetry,
    restoreRollbackSelection,
    rollbackSelectionConflicts,
    selectedRollbackChanges,
    verifyRollbackAttempt,
    type RollbackReview,
    type RollbackSelectionState,
    type SelectionDirection,
  } from "@spoolsync/core/workflow";
  import { onMount, tick, untrack } from "svelte";

  import { confirmDialog } from "../../components/confirm-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { fieldLabel, tr } from "../../i18n";
  import { describeSelectionRestore } from "../selection/describe-restore";
  import {
    executeHistoryRollback,
    loadHistoryRollbackPreview,
    type HistoryRollback,
  } from "./history-rollback";
  import { formatHistoryTime } from "./history-storage";
  import { describeRollbackAttempt, rollbackConfirmationDetails } from "./rollback-presentation";
  import {
    readRollbackReport,
    saveRollbackAttempt,
    type RollbackAttempt,
    type RollbackReport,
  } from "./rollback-report-storage";
  import { readRollbackSelection, saveRollbackSelection } from "./rollback-selection-history";
  import RollbackAttemptComparison from "./RollbackAttemptComparison.svelte";
  import RollbackReportDownload from "./RollbackReportDownload.svelte";
  import RollbackResults from "./RollbackResults.svelte";
  import RollbackSelection from "./RollbackSelection.svelte";

  let {
    rollback,
    session,
    initialReport,
    onApplied,
    onReportSaved,
    onClose,
  }: {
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
  const reviewableCount = $derived(
    reviewableChanges.reduce((count, change) => count + change.changes.length, 0),
  );
  const selectedChanges = $derived(
    selected ? selectedRollbackChanges(reviewableChanges, selected) : [],
  );
  const selectedFieldCount = $derived(
    selectedChanges.reduce((count, change) => count + change.changes.length, 0),
  );
  const conflicts = $derived(rollbackSelectionConflicts(selectedChanges));
  const ineligibleRetryRows = $derived(
    retryReview?.retry.results.filter(({ status }) => status === "skipped") ?? [],
  );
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
  const canReviewRetry = $derived(
    !comparing && isLatest && !latestAttempt?.pending && failed.length > 0,
  );
  const hasUnverified = $derived(
    !comparing && isLatest && viewedAttempt?.outcomes.some(({ status }) => status === "unverified"),
  );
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
    return () => {
      disposed = true;
    };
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
    message = tr("app.rb.checking");
    try {
      preview = await loadHistoryRollbackPreview(rollback);
      selectionState ??=
        readRollbackSelection(rollback.id) ??
        newRollbackSelection(preview.plan.changes.flatMap(changeParts).map(({ key }) => key));
      message = "";
    } catch (error) {
      preview = undefined;
      message = error instanceof Error ? error.message : tr("app.rb.checkFailed");
    } finally {
      busy = false;
    }
  }

  async function restore(): Promise<void> {
    if (
      !preview ||
      !selected ||
      !selectedFieldCount ||
      conflicts.length ||
      !statusArea ||
      busy ||
      finished
    )
      return;
    await runRestore(preview, selected);
  }

  async function reviewRetry(): Promise<void> {
    if (!canReviewRetry || !viewedAttempt || busy) return;
    const draftId = JSON.stringify([rollback.id, viewedAttempt.id]);
    const failures = failed;
    busy = true;
    message = tr("app.rb.checkingFailed");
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
      message = retry.selected.size ? "" : tr("app.rb.noneEligible");
      await tick();
      retryHeading?.focus();
    } catch (error) {
      message = error instanceof Error ? error.message : tr("app.rb.checkFailedFields");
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
    message = tr("app.rb.checkingResults");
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
      recordAttempt(
        verifyRollbackAttempt(attempt, fresh.inventory, new Date().toISOString(), automatic),
      );
      message = "";
    } catch (error) {
      message = error instanceof Error ? error.message : tr("app.rb.checkResultsFailed");
    } finally {
      busy = false;
    }
  }

  function recordAttempt(attempt: RollbackAttempt, checkpoint = false): void {
    const next = attempts.some(({ id }) => id === attempt.id)
      ? attempts.map((item) => (item.id === attempt.id ? attempt : item))
      : [...attempts, attempt];
    const saved = saveRollbackAttempt(rollback, attempt);
    if (checkpoint && !saved) throw new Error(tr("app.rb.checkpointFailed"));
    reportSaved = saved;
    attempts = reportSaved ? (readRollbackReport(rollback.id)?.report.attempts ?? next) : next;
    viewedId = attempt.id;
    if (reportSaved) onReportSaved();
  }

  async function runRestore(
    reviewed: RollbackReview,
    selection: ReadonlySet<string>,
    retry = false,
  ): Promise<void> {
    if (!statusArea) return;
    const status = statusArea;
    busy = true;
    message = "";
    try {
      const result = await executeHistoryRollback(
        rollback,
        reviewed,
        selection,
        {
          session,
          status,
          onApplied,
          isActive: () => !disposed,
          record(attempt) {
            recordAttempt(attempt, attempt.pending === true);
            if (attempt.pending) retryReview = undefined;
          },
          confirm: (details, changes) => {
            const fieldCount = changes.reduce((count, change) => count + change.changes.length, 0);
            const spoolCount = changes.length;
            return confirmDialog({
              title: tr("app.rb.confirmTitle"),
              body: [
                tr("app.rb.confirmBody", {
                  fields: fieldCount,
                  spools: spoolCount,
                  target: details.target,
                }),
                ...(details.rollback ? [tr("app.rb.confirmFile")] : []),
              ],
              details: rollbackConfirmationDetails(changes),
              confirmLabel: tr("app.rb.confirmLabel"),
              tone: "danger",
            });
          },
        },
        retry ? failed : undefined,
      );

      if (result.kind === "changed") {
        if (retryReview) {
          const fresh = result.review;
          retryReview = {
            ...retryReview,
            checked: fresh,
            retry: prepareRollbackRetry(failed, fresh.plan),
          };
        } else {
          preview = result.review;
        }
        message = retry ? tr("app.rb.changedRetry") : tr("app.rb.changed");
      } else if (result.kind === "recheck-failed") {
        if (!retryReview) preview = undefined;
        message = result.error instanceof Error ? result.error.message : tr("app.rb.recheckFailed");
      } else if (result.kind === "checkpoint-failed") {
        status.replaceChildren();
        message =
          result.error instanceof Error ? result.error.message : tr("app.rb.checkpointFailed");
      } else if (result.kind === "blocked") {
        message = tr("app.rb.blocked");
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
  <h3 id="rollback-preview-heading" tabindex="-1" bind:this={heading}>
    {saved ? tr("app.rb.resultsTitle") : tr("app.rb.previewTitle")}
  </h3>
  <p role="status">{message}</p>
  {#if viewedAttempt && !retryReview}
    {#if !reportSaved}
      <p role="status">{tr("app.rb.notSaved")}</p>
    {/if}
    <div class="button-row">
      {#if attempts.length > 1}
        <ToggleButton
          label={tr("app.rb.compareToggle")}
          pressed={comparing}
          disabled={busy}
          onclick={() => (comparing = !comparing)}
        />
      {/if}
      <RollbackReportDownload rollbackId={rollback.id} {attempts} />
    </div>
    {#if comparing}
      <RollbackAttemptComparison {attempts} currentId={viewedAttempt.id} />
    {:else}
      <label class="attempt-picker">
        {tr("app.rb.attemptPicker")}
        <select
          value={viewedAttempt.id}
          onchange={(event) => (viewedId = event.currentTarget.value)}
          disabled={busy}
        >
          {#each attempts.toReversed() as attempt, index (attempt.id)}
            <option value={attempt.id}>
              {describeRollbackAttempt(attempt, attempts.length - index)}
            </option>
          {/each}
        </select>
      </label>
      <p class="report-time">
        {tr("app.rb.lastChecked")}
        <time datetime={viewedAttempt.updatedAt}>{formatHistoryTime(viewedAttempt.updatedAt)}</time>
      </p>
      {#if viewedAttempt.pending}
        <p class="report-time">{tr("app.rb.pending")}</p>
      {/if}
      {#if !isLatest}<p class="report-time">{tr("app.rb.selectLatest")}</p>{/if}
      <div class="result-panel" bind:this={resultPanel}>
        <RollbackResults outcomes={viewedAttempt.outcomes} messages={viewedAttempt.messages} />
      </div>
    {/if}
  {:else if selected && (retryReview || preview)}
    {#if retryReview}<h4 tabindex="-1" bind:this={retryHeading}>{tr("app.rb.chooseRetry")}</h4>{/if}
    {#if reviewableCount || !retryReview}
      <p role="status">
        {tr("app.rb.selectedCount", {
          selected: selectedFieldCount,
          total: reviewableCount,
          count: selectedChanges.length,
        })}
      </p>
    {/if}
    {#if selectionStorage === "selection"}
      <p role="status">{tr("app.rb.selSaved")}</p>
    {:else if selectionStorage === "unavailable"}
      <p role="status">{tr("app.rb.selNotSaved")}</p>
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
          <li>{tr("app.rb.conflict", { id: conflict.sourceId, reason: conflict.reason })}</li>
        {/each}
      </ul>
    {/if}
    {#if retryReview && ineligibleRetryRows.length}
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger class="rollback-trigger">
          {tr("app.rb.unavailable", { count: ineligibleRetryRows.length })}
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>
            {#each ineligibleRetryRows as row (JSON.stringify([row.sourceId, row.field]))}
              <li>{row.label} · #{row.sourceId} · {fieldLabel(row.field)}. {row.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if !retryReview && preview?.plan.skipped.length}
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger class="rollback-trigger">
          {tr("app.rb.skippedCount", { count: preview.plan.skipped.length })}
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>
            {#each preview.plan.skipped as skip}
              <li>{skip.label}{skip.field ? ` · ${fieldLabel(skip.field)}` : ""} {skip.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if !retryReview && preview?.plan.creations.length}
      <Collapsible.Root>
        <Collapsible.Trigger class="rollback-trigger">
          {tr("app.rb.kept", { count: preview.plan.creations.length })}
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <ul>
            {#each preview.plan.creations as creation}<li>{creation.label}</li>{/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
  {/if}
  <div bind:this={statusArea} aria-live="polite"></div>
  <div class="button-row">
    {#if retryReview}
      {#if reviewableCount}
        <ButtonRoot
          class="button rollback-confirm"
          disabled={busy || !selectedFieldCount || conflicts.length > 0}
          onclick={restoreRetry}
        >
          {tr("app.rb.confirmRetry")}
        </ButtonRoot>
      {/if}
      <ButtonRoot class="button secondary" disabled={busy} onclick={closeRetry}>
        {tr("app.rb.backResults")}
      </ButtonRoot>
    {:else}
      {#if canReviewRetry}
        <ButtonRoot class="button" disabled={busy} onclick={reviewRetry}>
          {tr("app.rb.retryFailed")}
        </ButtonRoot>
      {/if}
      {#if hasUnverified}
        <ButtonRoot class="button secondary" disabled={busy} onclick={() => checkResults()}>
          {tr("app.rb.checkAgain")}
        </ButtonRoot>
      {/if}
    {/if}
    {#if !finished && preview?.plan.fields}
      <ButtonRoot
        class="button rollback-confirm"
        disabled={busy || !selectedFieldCount || conflicts.length > 0}
        onclick={restore}
      >
        {tr("app.rb.confirmRestore")}
      </ButtonRoot>
    {:else if !finished && !preview && !busy}
      <ButtonRoot class="button secondary" onclick={refresh}>
        {tr("app.rb.retryPreview")}
      </ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary" disabled={busy} onclick={onClose}>
      {tr("app.rb.closePreview")}
    </ButtonRoot>
  </div>
</section>

<style>
  .rollback-preview {
    display: grid;
    gap: 0.75rem;
    margin-block: 0.75rem;
    padding: 1.125rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-elevated);
    box-shadow: var(--shadow-sm);
  }
  .rollback-preview h3,
  .rollback-preview p {
    margin: 0;
  }
  .rollback-preview h3 {
    color: var(--ink);
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .rollback-preview h4 {
    margin: 0.25rem 0 0;
    color: var(--ink);
    font-size: 0.95rem;
    font-weight: 660;
    letter-spacing: -0.015em;
  }
  .rollback-preview p {
    color: var(--ink);
    font-size: 0.875rem;
    line-height: 1.5;
  }
  .rollback-preview p[role="status"]:empty {
    margin-block-start: -0.5rem;
  }
  .rollback-preview ul {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0.625rem 0.75rem 0.625rem 1.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 0.8125rem;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .rollback-preview ul[role="status"] {
    border-color: color-mix(in oklab, var(--danger) 35%, var(--line));
    background: color-mix(in oklab, var(--danger) 8%, var(--paper));
    color: var(--danger);
  }
  .result-panel {
    display: grid;
    gap: 0.75rem;
  }
  .report-time {
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  .attempt-picker {
    display: grid;
    gap: 0.375rem;
    max-inline-size: 28rem;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 640;
  }
  .attempt-picker select {
    min-block-size: 2.625rem;
    min-inline-size: 0;
    padding-block: 0.45rem;
    padding-inline-start: 0.75rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background-color: var(--surface-subtle);
    color: var(--ink);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .attempt-picker select:hover {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
    background-color: var(--paper);
  }
  .attempt-picker select:focus-visible {
    outline: none;
    border-color: var(--primary);
    background-color: var(--paper);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .rollback-preview .button-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  :global(.rollback-confirm:not(:disabled)) {
    background: var(--danger);
    border-color: var(--danger);
    color: var(--paper);
    box-shadow: var(--shadow-xs);
    transition:
      filter 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  :global(.rollback-confirm:not(:disabled):hover) {
    filter: brightness(0.92);
    box-shadow: var(--shadow-sm);
  }
  :global(.rollback-confirm:focus-visible) {
    outline: 2px solid var(--danger);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px color-mix(in oklab, var(--danger) 24%, transparent);
  }
  :global(.rollback-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-block-size: 2.25rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: transparent;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 640;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  :global(.rollback-trigger:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 24%, transparent);
  }
  :global(.rollback-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
  }
  @media (prefers-reduced-motion: reduce) {
    .attempt-picker select,
    :global(.rollback-confirm:not(:disabled)),
    :global(.rollback-trigger) {
      transition: none;
    }
  }
</style>
