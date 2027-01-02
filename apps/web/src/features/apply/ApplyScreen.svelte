<script lang="ts">
  import {
    SOURCE_LABELS,
    type ApplyLogEntry,
    type CommonSpool,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import {
    buildWorkspacePlan,
    changeSelectionHistory,
    restrictApplySelection,
    restoreSelectionHistory,
    reviewCounts,
    summarizeApplyPlan,
    type CorrectableHealthIssue,
    type HealthCorrection,
    type SelectionDirection,
    type SelectionHistory,
  } from "@spoolsync/core/workflow";
  import type {
    HealthBatchSnapshot,
    HistoryDirection,
    StagedHealthFix,
  } from "@spoolsync/core/workflow";
  import { isTypingTarget } from "@spoolsync/web-shared/features/keyboard-shortcuts/shortcuts";
  import { onMount } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { acceptedRecordEdits } from "../cleanup/record-edits";
  import BulkHealthFixes from "../health/BulkHealthFixes.svelte";
  import { healthDraftScope } from "../health/drafts";
  import { fileDownloadSources, planCliCommand, planSummaryText } from "../review/sample-link";
  import SyncSampleNotice from "../review/SyncSampleNotice.svelte";
  import { describeSelectionRestore } from "../selection/describe-restore";
  import SelectionHistoryControls from "../selection/SelectionHistoryControls.svelte";
  import { readPreferences, updatePreferences } from "../settings/preferences";
  import { WRITABLE_API_SOURCES } from "../sources/server-connections";
  import type { ApplyController } from "./apply-controller";
  import { applySelectionId, readApplySelection, saveApplySelection } from "./apply-selection";
  import ApplyPlanTools from "./ApplyPlanTools.svelte";
  import ApplySourceCard from "./ApplySourceCard.svelte";
  import { extraDownloadActions, sourceActionNote } from "./source-actions";
  import { createWorkspaceApply, createWorkspaceDownload } from "./workspace-apply";

  let {
    session,
    inventoryRevision,
    healthBatch,
    draftScope,
    legacyHealthExcluded,
    correctionOptions,
    onStageHealthFix,
    onRemoveHealthFix,
    onRestoreHealthBatch,
    onBack,
    onInventoryRefresh,
  }: {
    session: SyncSession;
    inventoryRevision: number;
    healthBatch: HealthBatchSnapshot | null;
    draftScope: string;
    legacyHealthExcluded: ReadonlySet<string>;
    correctionOptions?: ReadonlyMap<CorrectableHealthIssue, CommonSpool[]>;
    onStageHealthFix: (correction: HealthCorrection, editingId: number | null) => boolean;
    onRemoveHealthFix: (id: number) => void;
    onRestoreHealthBatch: (direction: HistoryDirection) => readonly StagedHealthFix[];
    onBack: () => void;
    onInventoryRefresh: (appliedSession: SyncSession) => void;
  } = $props();
  const healthCorrections = $derived(healthBatch?.fixes ?? null);
  let revision = $state(0);
  let busy = $state(false);
  let healthFixEditorOpen = $state(false);
  const applyDisabled = $derived(busy || healthFixEditorOpen);
  let exportStatus = $state<HTMLDivElement>();
  const downloads = createWorkspaceDownload();
  let applyStatus = $state<HTMLDivElement>();
  let rollbackBeforeWrite = $state(true);
  let controller = $state<ApplyController | null>(null);
  let writeLogs = $state<ApplyLogEntry[]>([]);
  let writeLogSource = $state<WritableSourceId | null>(null);
  // Accepted cleanups and reference values join the plan, as on the website's Sync page.
  const recordEdits = $derived.by(() => {
    void revision;
    void inventoryRevision;
    return acceptedRecordEdits(session.loaded.values());
  });
  const fullPlan = $derived.by(() => {
    void revision;
    void inventoryRevision;
    return buildWorkspacePlan(
      session,
      healthCorrections,
      healthCorrections ? undefined : recordEdits.edits,
    );
  });
  const noExclusions = new Set<string>();
  const selectionId = $derived(applySelectionId(draftScope, Boolean(healthCorrections)));
  let draft = $state.raw<{
    id: string;
    state: SelectionHistory;
    saved: ReturnType<typeof saveApplySelection>;
  }>();
  let selectionMessage = $state("");
  const savedSelection = $derived(draft?.id === selectionId ? draft : undefined);
  const selection = $derived(
    restrictApplySelection(
      fullPlan,
      savedSelection?.state ??
        readApplySelection(selectionId, healthCorrections ? legacyHealthExcluded : noExclusions),
    ),
  );
  const excluded = $derived(selection.selected);
  const outputs = $derived(summarizeApplyPlan(fullPlan, excluded));
  const includedOutputs = $derived(outputs.filter(({ included }) => included.length));
  const changeCount = $derived(
    includedOutputs.reduce((total, { included }) => total + included.length, 0),
  );
  /** Sources loaded from a server that this app can write back to. */
  const remoteSources = $derived.by((): ReadonlySet<WritableSourceId> => {
    void revision;
    void inventoryRevision;
    return new Set(
      WRITABLE_API_SOURCES.filter((source) => session.loaded.get(source)?.origin === "api"),
    );
  });
  const counts = $derived.by(() => {
    void revision;
    void inventoryRevision;
    return healthCorrections ? null : reviewCounts(session);
  });
  const unresolvedSuggestions = $derived(counts?.suggestionCount ?? 0);
  const unresolvedConflicts = $derived(counts?.conflictCount ?? 0);
  const fileSources = $derived(fileDownloadSources(outputs, remoteSources));

  function planSummary(): string {
    return planSummaryText({
      outputs,
      unresolved: counts ? [...counts.conflicts.values()].filter(Boolean).length : 0,
      pending: unresolvedSuggestions,
    });
  }

  function cliCommand() {
    return planCliCommand({
      loaded: session.loaded,
      match: session.match,
      resolutions: session.resolutions,
      decisions: session.matchDecisions(),
      fullPlan,
      excluded,
    });
  }

  /** Downloads each changed file in turn; browsers may ask before allowing several downloads. */
  async function downloadAll(): Promise<void> {
    if (applyDisabled || !exportStatus) return;
    busy = true;
    exportStatus.replaceChildren();
    try {
      for (const source of fileSources) {
        const loaded = session.loaded.get(source);
        const changes = outputs.find((entry) => entry.source === source)?.included;
        if (!loaded || !changes?.length) continue;
        const result = document.createElement("div");
        exportStatus.append(result);
        await downloads.run(source, () => loaded, changes, result);
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    } finally {
      busy = false;
    }
  }

  function rememberSelection(state: SelectionHistory, id = selectionId): void {
    draft = { id, state, saved: saveApplySelection(id, state) };
  }

  function selectChange(keys: readonly string[], include: boolean): void {
    if (busy) return;
    const next = changeSelectionHistory(selection, keys, !include);
    if (next === selection) return;
    rememberSelection(next);
    selectionMessage = "";
  }

  function restoreSelection(direction: SelectionDirection): boolean {
    if (busy) return false;
    const result = restoreSelectionHistory(selection, direction);
    if (!result) return false;
    rememberSelection(result.state);
    selectionMessage = describeSelectionRestore(
      direction,
      { ...result.step, include: !result.step.include },
      "change",
    );
    return true;
  }

  function selectionShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    if (
      !outputs.length ||
      isTypingTarget(event.target instanceof Element ? event.target : null) ||
      document.querySelector("dialog[open]")
    )
      return;
    const key = event.key.toLowerCase();
    if (key === "z" && restoreSelection(event.shiftKey ? "redo" : "undo")) event.preventDefault();
    if (key === "y" && event.ctrlKey && !event.shiftKey && restoreSelection("redo"))
      event.preventDefault();
  }

  async function download(source: WritableSourceId, alternateIndex?: number): Promise<void> {
    if (applyDisabled || !exportStatus) return;
    const loaded = session.loaded.get(source);
    const changes = outputs.find((entry) => entry.source === source)?.included;
    if (!loaded || !changes?.length) return;
    if (
      source === "bambuddy" &&
      loaded.origin !== "api" &&
      !changes.some((c) => c.kind === "create")
    )
      return;
    busy = true;
    try {
      await downloads.run(source, () => loaded, changes, exportStatus, alternateIndex);
    } finally {
      busy = false;
    }
  }

  async function applyToServer(source: WritableSourceId): Promise<void> {
    const changes = outputs.find((entry) => entry.source === source)?.included ?? [];
    if (
      !controller ||
      !applyStatus ||
      !remoteSources.has(source) ||
      !changes.length ||
      applyDisabled
    )
      return;
    const previousLogs = controller.logs.get(source);
    busy = true;
    try {
      await controller.run(source, changes, applyStatus);
      const result = controller.logs.get(source);
      if (result && result !== previousLogs) {
        writeLogs = result;
        writeLogSource = source;
        applyStatus?.replaceChildren();
      }
    } finally {
      busy = false;
      revision++;
    }
  }

  function setRollbackBeforeWrite(enabled: boolean): void {
    rollbackBeforeWrite = enabled;
    updatePreferences({ rollbackBeforeApply: enabled ? undefined : false });
  }

  onMount(() => {
    rollbackBeforeWrite = readPreferences().rollbackBeforeApply !== false;
    controller = createWorkspaceApply(session, () => {
      revision++;
      // A write reloads the applied source, which changes the inventory scope; carry the
      // exclusions over so they still hold for the next source written.
      rememberSelection(
        selection,
        applySelectionId(healthDraftScope(session.loaded.values()), Boolean(healthCorrections)),
      );
      onInventoryRefresh(session);
    });
    revision++;
  });
</script>

<svelte:window onkeydown={selectionShortcut} />

{#snippet writeSafety(source: WritableSourceId)}
  <section class="remote-apply" aria-labelledby={`${source}-apply-heading`}>
    <h3 id={`${source}-apply-heading`}>
      {tr("app.apply.safety", { service: SOURCE_LABELS[source] })}
    </h3>
    <label class="rollback-option">
      <input
        type="checkbox"
        checked={rollbackBeforeWrite}
        disabled={busy}
        onchange={(event) => setRollbackBeforeWrite(event.currentTarget.checked)}
      />
      <span>
        <strong>{tr("app.apply.rollback")}</strong><small>
          {tr("app.apply.rollbackHint", { service: SOURCE_LABELS[source] })}
        </small>
      </span>
    </label>
  </section>
{/snippet}

{#if !session}
  <p role="status">{tr("app.apply.preparing")}</p>
{:else}
  <header>
    <h1 class="page-heading">
      {healthCorrections ? tr("app.page.healthPreview") : tr("app.page.apply")}
    </h1>
    {#if healthCorrections}
      <p class="page-description">{tr("app.apply.healthDesc")}</p>
    {:else}
      <p class="page-description">{tr("app.apply.desc")}</p>
    {/if}
  </header>
  {#if !healthCorrections}
    <SyncSampleNotice loaded={session.loaded} />
  {/if}
  {#if healthBatch && correctionOptions}
    <BulkHealthFixes
      options={correctionOptions}
      batch={healthBatch}
      {draftScope}
      disabled={busy}
      onStage={onStageHealthFix}
      onRemove={onRemoveHealthFix}
      onRestore={onRestoreHealthBatch}
      onEditingChange={(open) => (healthFixEditorOpen = open)}
    />
  {/if}
  {#if !healthCorrections && (unresolvedSuggestions || unresolvedConflicts)}
    <div class="notice" role="status">
      <strong>{tr("app.apply.open")}</strong>
      {#if unresolvedSuggestions}
        {tr("app.apply.openMatches", { count: unresolvedSuggestions })}
      {/if}
      {#if unresolvedConflicts}{tr("app.apply.openFields", { count: unresolvedConflicts })}{/if}
      {tr("app.apply.openReturn")}
    </div>
  {/if}
  {#if !outputs.length}
    <section class="empty-state">
      <h2 class="section-heading">
        {healthCorrections ? tr("app.apply.noHealth") : tr("app.apply.noChanges")}
      </h2>
      {#if !healthCorrections}
        <p>{tr("app.apply.noChangesHint")}</p>
      {/if}
    </section>
  {:else}
    <section class="section-block" aria-labelledby="plan-heading">
      <div class="section-intro">
        <h2 id="plan-heading" class="section-heading">{tr("app.apply.plan")}</h2>
        <p role="status">
          {#if changeCount}
            {tr(healthCorrections ? "app.apply.planCountHealth" : "app.apply.planCount", {
              count: changeCount,
              sources: includedOutputs.length,
            })}
          {:else}
            {tr("app.apply.chooseOne")}
          {/if}
        </p>
      </div>
      <p class="selection-status" role="status">{savedSelection ? selectionMessage : ""}</p>
      {#if savedSelection?.saved === "selection"}
        <p role="status">{tr("app.apply.saved")}</p>
      {:else if savedSelection?.saved === "unavailable"}
        <p role="status">{tr("app.apply.notSaved")}</p>
      {/if}
      {#snippet selectionHistory()}
        <div class="apply-selection-history">
          <SelectionHistoryControls
            label={tr("app.apply.selHistory")}
            canUndo={!busy && selection.undo.length > 0}
            canRedo={!busy && selection.redo.length > 0}
            onRestore={restoreSelection}
          />
        </div>
      {/snippet}
      {#if changeCount}
        <ApplyPlanTools
          summary={planSummary}
          cliCommand={healthCorrections ? undefined : cliCommand}
          {fileSources}
          {busy}
          disabled={applyDisabled}
          onDownloadAll={downloadAll}
          history={selectionHistory}
        />
      {:else}
        <div class="history-only">{@render selectionHistory()}</div>
      {/if}
      <div class="service-actions">
        {#each outputs as { source, changes, included, updates, creations } (source)}
          {@const remote = remoteSources.has(source)}
          <ApplySourceCard
            {source}
            label={SOURCE_LABELS[source]}
            {changes}
            {excluded}
            {updates}
            {creations}
            action={
              remote
                ? busy
                  ? tr("app.apply.applying")
                  : tr("app.apply.writeTo", { service: SOURCE_LABELS[source] })
                : busy
                  ? tr("app.apply.preparingFile")
                  : tr("app.apply.downloadFile")
            }
            {remote}
            disabled={
              applyDisabled || !included.length || (source === "bambuddy" && !remote && !creations)
            }
            selectionDisabled={busy}
            corrections={Boolean(healthCorrections)}
            options={remote && included.length ? writeSafety : undefined}
            extraActions={extraDownloadActions(
              source,
              session.loaded.get(source),
              included,
              applyDisabled,
            )}
            note={sourceActionNote(source, session.loaded.get(source))}
            onAction={() => (remote ? void applyToServer(source) : void download(source))}
            onExtraDownload={(alternateIndex) => void download(source, alternateIndex)}
            onSelection={selectChange}
          />
        {/each}
      </div>
    </section>
  {/if}
  <div bind:this={applyStatus} class="apply-status" aria-live="polite"></div>
  {#if writeLogs.length}
    <section class="apply-results" aria-labelledby="apply-results-heading">
      <h2 id="apply-results-heading">
        {tr("app.apply.results", {
          service: writeLogSource ? SOURCE_LABELS[writeLogSource] : tr("app.apply.service"),
        })}
      </h2>
      <ul>
        {#each writeLogs as entry, index (`${entry.groupId}-${index}`)}
          <li class:failed={!entry.ok}>
            <span aria-hidden="true">{entry.ok ? "✓" : "!"}</span><span>{entry.message}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  <div bind:this={exportStatus} class="export-status" aria-live="polite"></div>
  <div class="bottom-actions">
    <ButtonRoot class="button secondary" disabled={busy} onclick={onBack}>
      {healthCorrections ? tr("app.apply.backHealth") : tr("app.apply.backReview")}
    </ButtonRoot>
    {#if !healthCorrections}
      <a class="button secondary" href="#/tools">{tr("app.apply.openHealth")}</a>
    {/if}
    <a class="button secondary" href="#/inventory">{tr("app.load.back")}</a>
  </div>
{/if}

<style>
  .section-intro p {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .history-only {
    margin-block: 14px;
  }
  .selection-status:empty {
    margin: 0;
  }
  .selection-status:not(:empty) {
    color: var(--muted);
    font-size: 13px;
  }
  .remote-apply {
    align-items: center;
    background: var(--orange-soft);
    border: 1px solid color-mix(in oklab, var(--primary) 30%, var(--line));
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    justify-content: space-between;
    margin-block-start: 1rem;
    padding: 1.1rem 1.25rem;
  }
  .remote-apply h3 {
    font-size: 14px;
    margin: 0;
  }
  .rollback-option {
    align-items: flex-start;
    cursor: pointer;
    display: flex;
    gap: 0.6rem;
    max-width: 420px;
  }
  .rollback-option input {
    accent-color: var(--primary);
    margin-block-start: 0.15rem;
  }
  .rollback-option span {
    display: grid;
    gap: 0.2rem;
  }
  .rollback-option strong {
    font-size: 12px;
  }
  .rollback-option small {
    color: var(--muted);
    font-size: 11px;
    line-height: 1.4;
  }
  .apply-status:not(:empty),
  .export-status:not(:empty) {
    margin-block-start: 1rem;
  }
  .apply-results {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    margin-block-start: 1.4rem;
    padding: 1.1rem 1.25rem;
  }
  .apply-results h2 {
    font-size: 15px;
    margin: 0;
  }
  .apply-results ul {
    display: grid;
    gap: 0.45rem;
    list-style: none;
    margin: 0.8rem 0 0;
    padding: 0;
  }
  .apply-results li {
    align-items: start;
    color: var(--green);
    display: flex;
    font-size: 13px;
    gap: 0.55rem;
    line-height: 1.5;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .apply-results li > span:first-child {
    flex: none;
    font-weight: 700;
    inline-size: 1.1em;
    text-align: center;
  }
  .apply-results li.failed {
    background: color-mix(in oklab, var(--danger) 8%, transparent);
    border-inline-start: 3px solid var(--danger);
    border-radius: 8px;
    color: var(--danger);
    font-weight: 600;
    padding: 0.5rem 0.7rem;
  }
  .bottom-actions :global(.button):focus-visible,
  .rollback-option input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .rollback-option {
      min-block-size: 44px;
    }
  }
  /* Printing gives the plan on paper: the changes stay, the controls and write options go. */
  @media print {
    .remote-apply,
    .bottom-actions,
    .selection-status,
    .apply-selection-history {
      display: none !important;
    }
    .apply-results li {
      color: #000;
    }
  }
</style>
