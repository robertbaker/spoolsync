<script lang="ts">
  import { tick, untrack } from "svelte";
  import { BULK_EDIT_LIMITS, MAX_EDIT_GRAMS, formatValue } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import {
    HEALTH_CORRECTION_FIELDS,
    HEALTH_LABELS,
    healthCorrectionWeightLimit,
    spoolKey,
    type CorrectableHealthIssue,
    type HealthCorrection,
  } from "@spoolsync/core/workflow";
  import { spoolTitle } from "~/scripts/sync/spool-title";
  import { healthHistoryLimit, stagedAssignments, type HealthBatchSnapshot, type HistoryDirection, type StagedHealthFix } from "@spoolsync/core/workflow";
  import { readHealthEditor, saveHealthEditor } from "../lib/health-drafts";
  import { emptySpoolFilters, filterSpools, hasSpoolFilters, type SpoolFilters } from "@spoolsync/core/workflow";
  import HealthSpoolFilters from "./HealthSpoolFilters.svelte";
  import HealthBatchHistory from "./HealthBatchHistory.svelte";
  import SelectionHistoryControls from "./SelectionHistoryControls.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import ToggleButton from "./ToggleButton.svelte";

  let { options, batch, draftScope, onStage, onRemove, onRestore, onPreview, onEditingChange, disabled = false }: {
    options: ReadonlyMap<CorrectableHealthIssue, CommonSpool[]>;
    batch: HealthBatchSnapshot;
    draftScope: string;
    onStage: (correction: HealthCorrection, editingId: number | null) => boolean;
    onRemove: (id: number) => void;
    onRestore: (direction: HistoryDirection) => readonly StagedHealthFix[];
    onPreview?: () => void;
    onEditingChange?: (editing: boolean) => void;
    disabled?: boolean;
  } = $props();

  type SelectionStep = { keys: ReadonlySet<string>; action: string };
  const pageSize = 20;
  const corrections = $derived(batch.fixes);
  const initial = untrack(() => batch);
  const initialScope = untrack(() => draftScope);
  const surface = untrack(() => onPreview ? "health" : "preview");
  const draft = readHealthEditor(initialScope, surface);
  const initialEdit = initial.fixes.find((fix) => fix.id === draft?.editingId && fix.issue === draft?.issue);
  let opened = $state(draft?.opened ?? Boolean(initial.fixes.length || initial.canUndo || initial.canRedo));
  let issue = $state<CorrectableHealthIssue | undefined>(
    draft?.issue ?? initial.fixes.at(-1)?.issue ?? untrack(() => options.keys().next().value),
  );
  let editingId = $state<number | null>(initialEdit?.id ?? null);
  let adding = $state(draft?.adding ?? false);
  let selected = $state.raw<ReadonlySet<string>>(new Set(draft?.selected));
  let undoSelection = $state.raw<readonly SelectionStep[]>(draft?.undo.map(({ keys, action }) => ({ keys: new Set(keys), action })) ?? []);
  let redoSelection = $state.raw<readonly SelectionStep[]>(draft?.redo.map(({ keys, action }) => ({ keys: new Set(keys), action })) ?? []);
  let selectedOnly = $state(draft?.selectedOnly ?? false);
  let grams = $state<number | undefined>(draft?.grams);
  let location = $state(draft?.location ?? "");
  let editorSaved = $state(true);
  let status = $state("");
  let visibleCount = $state(pageSize);
  let filters = $state.raw<SpoolFilters>(draft?.filters ?? { ...emptySpoolFilters });
  let issueSelect = $state<HTMLSelectElement>();
  let selectedViewButton = $state<HTMLButtonElement>();
  let selectionForm = $state<HTMLFormElement>();
  let batchHeading = $state<HTMLHeadingElement>();
  let editorTrigger: HTMLButtonElement | undefined;

  const activeIssue = $derived(issue && options.has(issue) ? issue : options.keys().next().value);
  const field = $derived(activeIssue && HEALTH_CORRECTION_FIELDS[activeIssue]);
  const rows = $derived(activeIssue ? options.get(activeIssue) ?? [] : []);
  const assigned = $derived(activeIssue ? stagedAssignments(corrections, activeIssue, editingId) : new Map<string, StagedHealthFix>());
  const availableRows = $derived(rows.filter((spool) => !assigned.has(spoolKey(spool))));
  const matches = $derived(filterSpools(rows, filters));
  const availableMatches = $derived(matches.filter((spool) => !assigned.has(spoolKey(spool))));
  const matchingKeys = $derived(new Set(availableMatches.map(spoolKey)));
  const selectedRows = $derived(availableRows.filter((spool) => selected.has(spoolKey(spool))));
  const displayRows = $derived(selectedOnly
    ? selectedRows
    : [...availableMatches, ...matches.filter((spool) => assigned.has(spoolKey(spool)))]);
  const filtered = $derived(hasSpoolFilters(filters));
  const selectedMatchCount = $derived(selected.intersection(matchingKeys).size);
  const hiddenSelectionCount = $derived(selectedRows.length - selectedMatchCount);
  const weightLimit = $derived(healthCorrectionWeightLimit(selectedRows));
  const value = $derived(field === "location" ? location.trim() : grams);
  const staged = $derived(corrections.find((correction) => correction.id === editingId));
  const firstAddableIssue = $derived([...options].find(([choice, candidates]) => {
    const taken = stagedAssignments(corrections, choice, null);
    return candidates.some((spool) => !taken.has(spoolKey(spool)));
  })?.[0]);
  const canStage = $derived(
    selectedRows.length > 0 && value !== undefined && value !== "" &&
    (value !== staged?.value || !selected.isSubsetOf(staged.spoolKeys) || selected.size !== staged.spoolKeys.size),
  );

  $effect(() => {
    onEditingChange?.(adding || editingId !== null);
  });

  $effect(() => {
    if (draftScope !== initialScope) return;
    editorSaved = saveHealthEditor(draftScope, surface, {
      opened, adding, issue, editingId, selected: [...selected], selectedOnly, grams, location, filters,
      undo: undoSelection.map(({ keys, action }) => ({ keys: [...keys], action })),
      redo: redoSelection.map(({ keys, action }) => ({ keys: [...keys], action })),
    });
  });

  function updateFilters(next: SpoolFilters): void {
    filters = next;
    visibleCount = pageSize;
  }

  function loadEditor(next: CorrectableHealthIssue, correction?: StagedHealthFix, keepFilters = false): void {
    issue = next;
    editingId = correction?.id ?? null;
    selected = new Set(correction?.spoolKeys);
    undoSelection = [];
    redoSelection = [];
    selectedOnly = false;
    grams = typeof correction?.value === "number" ? correction.value : undefined;
    location = typeof correction?.value === "string" ? correction.value : "";
    visibleCount = pageSize;
    if (!keepFilters) filters = { ...emptySpoolFilters };
    status = "";
  }

  async function addFix(trigger: HTMLButtonElement): Promise<void> {
    if (disabled || adding || editingId !== null || !firstAddableIssue) return;
    editorTrigger = trigger;
    adding = true;
    loadEditor(firstAddableIssue);
    await tick();
    issueSelect?.focus();
  }

  async function editFix(fix: StagedHealthFix, trigger: HTMLButtonElement): Promise<void> {
    if (editingId !== null || adding) return;
    editorTrigger = trigger;
    loadEditor(fix.issue, fix);
    await tick();
    if (onPreview) issueSelect?.focus();
    else selectionForm?.querySelector<HTMLElement>(".fix-toolbar input")?.focus();
  }

  async function cancelEditor(): Promise<void> {
    adding = false;
    if (activeIssue) loadEditor(activeIssue);
    await tick();
    (editorTrigger ?? batchHeading)?.focus();
  }

  function correctionValue(correction: HealthCorrection): string {
    return typeof correction.value === "number" ? `${correction.value} g` : correction.value;
  }

  function toggleSelectedView(): void {
    selectedOnly = !selectedOnly;
    visibleCount = pageSize;
  }

  function clearSelection(): void {
    changeSelection(new Set(), "clearing the selection");
    selectedViewButton?.focus();
  }

  function changeSelection(next: ReadonlySet<string>, action: string): void {
    if (next.size === selected.size && next.isSubsetOf(selected)) return;
    undoSelection = [...undoSelection.slice(1 - healthHistoryLimit), { keys: selected, action }];
    redoSelection = [];
    selected = next;
    status = "";
  }

  function restoreSelection(direction: "undo" | "redo"): boolean {
    const step = (direction === "undo" ? undoSelection : redoSelection).at(-1);
    if (!step) return false;
    const current = { keys: selected, action: step.action };
    if (direction === "undo") {
      undoSelection = undoSelection.slice(0, -1);
      redoSelection = [...redoSelection, current];
    } else {
      redoSelection = redoSelection.slice(0, -1);
      undoSelection = [...undoSelection, current];
    }
    selected = step.keys;
    status = `${direction === "undo" ? "Undid" : "Redid"} ${step.action}.`;
    return true;
  }

  function selectionShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target;
    if (!(target instanceof HTMLButtonElement || (target instanceof HTMLInputElement && target.type === "checkbox"))) return;
    if (!selectionForm?.contains(target)) return;
    const key = event.key.toLowerCase();
    if (key === "z" && restoreSelection(event.shiftKey ? "redo" : "undo")) event.preventDefault();
    if (key === "y" && event.ctrlKey && !event.shiftKey && restoreSelection("redo")) event.preventDefault();
  }

  function selectRecord(spool: CommonSpool, input: HTMLInputElement): void {
    const next = new Set(selected);
    const key = spoolKey(spool);
    if (input.checked) {
      next.add(key);
    } else {
      next.delete(key);
      if (selectedOnly) {
        const item = input.closest("li");
        const nextControl = item?.nextElementSibling?.querySelector("input");
        const previousControl = item?.previousElementSibling?.querySelector("input");
        (nextControl ?? previousControl ?? selectedViewButton)?.focus();
      }
    }
    changeSelection(next, input.checked ? "selecting a spool" : "deselecting a spool");
  }

  async function stage(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (disabled || !activeIssue || !canStage || value === undefined || value === "") return;
    const saved = onStage({ issue: activeIssue, spoolKeys: new Set(selectedRows.map(spoolKey)), value }, editingId);
    if (!saved) {
      status = "The selection changed. Check which records are already staged and try again.";
      return;
    }
    const wasEditing = editingId !== null;
    adding = false;
    loadEditor(activeIssue, undefined, true);
    status = wasEditing ? "Staged fix updated." : "Fix added to the batch.";
    if (!onPreview) {
      await tick();
      (editorTrigger ?? batchHeading)?.focus();
    }
  }

  async function remove(fix: StagedHealthFix, trigger: HTMLButtonElement): Promise<void> {
    const row = trigger.closest("li");
    const next = row?.nextElementSibling ?? row?.previousElementSibling;
    onRemove(fix.id);
    if (fix.id === editingId) loadEditor(fix.issue);
    status = "Staged fix removed.";
    await tick();
    if (onPreview) issueSelect?.focus();
    else (next?.querySelector("button") ?? batchHeading)?.focus();
  }

  function restoreBatch(direction: HistoryDirection): void {
    const editing = staged;
    const restored = onRestore(direction);
    status = "";
    if (!editing) return;
    const restoredFix = restored.find((fix) => fix.id === editing.id);
    if (restoredFix !== editing) loadEditor(editing.issue, restoredFix, true);
  }
</script>

<svelte:window onkeydown={selectionShortcut} />

{#if !editorSaved}
  <p class="notice" role="status">The browser couldn’t save your fix editor. Keep this page open to preserve your draft.</p>
{/if}

{#snippet editor()}
  <form class="fix-form" class:preview-editor={!onPreview} aria-label={onPreview ? undefined : adding ? "Add staged fix" : `Edit ${activeIssue ? HEALTH_LABELS[activeIssue] : "staged fix"}`} bind:this={selectionForm} onsubmit={stage}>
    {#if onPreview || adding}
      <div class="fix-toolbar">
        <label class="field">
          Health issue
          <select bind:this={issueSelect} value={activeIssue} onchange={(event) => loadEditor(event.currentTarget.value as CorrectableHealthIssue)}>
            {#each options.keys() as choice (choice)}
              <option value={choice}>{HEALTH_LABELS[choice]}</option>
            {/each}
          </select>
        </label>
      </div>
    {/if}
    <div class="button-row">
      <ToggleButton
        label="Selected only"
        bind:button={selectedViewButton}
        pressed={selectedOnly}
        onclick={toggleSelectedView}
      />
      <ButtonRoot class="button secondary" disabled={!selectedRows.length} onclick={clearSelection}>Clear selection</ButtonRoot>
    </div>
    <SelectionHistoryControls canUndo={Boolean(undoSelection.length)} canRedo={Boolean(redoSelection.length)}
      onRestore={restoreSelection} />
    {#if !selectedOnly}
      <HealthSpoolFilters {rows} {filters} onChange={updateFilters} />
      <div class="button-row">
        <ButtonRoot
          class="button secondary"
          disabled={matchingKeys.isSubsetOf(selected)}
          focusableWhenDisabled
          onclick={() => changeSelection(selected.union(matchingKeys), filtered ? "selecting matching spools" : "selecting all available spools")}
        >{filtered ? `Select all matching (${matchingKeys.size})` : `Select all ${matchingKeys.size} available`}</ButtonRoot>
        {#if filtered}
          <ButtonRoot
            class="button secondary"
            disabled={!selectedMatchCount}
            focusableWhenDisabled
            onclick={() => changeSelection(selected.difference(matchingKeys), "deselecting matching spools")}
          >Deselect matching ({selectedMatchCount})</ButtonRoot>
        {/if}
      </div>
    {/if}
    {#if displayRows.length}
      <ul class="fix-records" aria-label={selectedOnly ? "Selected spools" : "Eligible spools"}>
        {#each displayRows.slice(0, visibleCount) as spool (spoolKey(spool))}
          {@const assignment = assigned.get(spoolKey(spool))}
          <li>
            <label class="record">
              <input type="checkbox" checked={selected.has(spoolKey(spool))} disabled={Boolean(assignment)} onchange={(event) => selectRecord(spool, event.currentTarget)} />
              <span>
                <strong>{spoolTitle(spool)}</strong><small>{SOURCE_LABELS[spool.source]} · #{spool.sourceId}</small>
                {#if assignment}<small>Already staged · {correctionValue(assignment)}</small>{/if}
              </span>
              {#if field}<small>{formatValue(field, spool[field])}</small>{/if}
            </label>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="fix-status">{selectedOnly ? "No spools selected. Turn off Selected only to pick spools." : "No eligible spools match these filters."}</p>
    {/if}
    {#if displayRows.length > visibleCount}
      <ButtonRoot class="button secondary" onclick={() => visibleCount += pageSize}>Show more spools</ButtonRoot>
    {/if}
    <p class="fix-status" role="status">
      {#if selectedOnly}
        {selectedRows.length} selected
        {#if displayRows.length > visibleCount} · Showing {visibleCount} of {displayRows.length}{/if}
      {:else if filtered}
        {selectedRows.length} selected · {matchingKeys.size} available {matchingKeys.size === 1 ? "match" : "matches"}
        {#if hiddenSelectionCount} · {hiddenSelectionCount} selected outside these filters{/if}
      {:else}
        {selectedRows.length} of {availableRows.length} available records selected
      {/if}
    </p>
    <div class="fix-toolbar">
      {#if field === "location"}
        <label class="field">
          New location
          <input type="text" bind:value={location} required maxlength={BULK_EDIT_LIMITS.location} />
        </label>
      {:else}
        <label class="field">
          Remaining weight for each spool (g)
          <input type="number" bind:value={grams} required min="0" max={weightLimit} step="0.1"
            aria-describedby={weightLimit < MAX_EDIT_GRAMS ? "health-weight-limit" : undefined} />
        </label>
      {/if}
      <ButtonRoot
        class="button"
        type="submit"
        disabled={!canStage}
      >{staged ? "Update staged fix" : "Stage fix"}</ButtonRoot>
      {#if (staged || adding) && activeIssue}
        <ButtonRoot class="button secondary" onclick={cancelEditor}>{adding ? "Cancel" : "Cancel edit"}</ButtonRoot>
      {/if}
    </div>
    {#if field === "remainingWeight" && weightLimit < MAX_EDIT_GRAMS}
      <p class="fix-status" id="health-weight-limit">Maximum {weightLimit} g based on the smallest full weight in your selection.</p>
    {/if}
    <p class="fix-status" role="status">{status}</p>
  </form>
{/snippet}

{#snippet stagedBatch()}
  {#if corrections.length || batch.canUndo || batch.canRedo}
    <section class="fix-batch" class:preview-batch={!onPreview} aria-labelledby="health-batch-title">
      <div class="batch-heading">
        <div>
          <h2 id="health-batch-title" tabindex="-1" bind:this={batchHeading}>Staged fixes</h2>
          <p class="fix-status" role="status">{corrections.length} {corrections.length === 1 ? "fix" : "fixes"} staged</p>
        </div>
        {#if onPreview}
          <ButtonRoot class="button" disabled={!corrections.length} onclick={onPreview}>Preview batch</ButtonRoot>
        {:else}
          <ButtonRoot
            class="button secondary"
            aria-expanded={adding}
            disabled={disabled || adding || editingId !== null || !firstAddableIssue}
            focusableWhenDisabled
            onclick={(event) => addFix(event.currentTarget)}
          >Add fix</ButtonRoot>
        {/if}
      </div>
      <HealthBatchHistory {batch} {disabled} onRestore={restoreBatch} />
      {#if adding}
        {@render editor()}
      {:else if !onPreview && editingId === null}
        <p class="fix-status" role="status">{status}</p>
      {/if}
      {#if corrections.length}
        <ul>
          {#each corrections as correction, index (correction.id)}
            {@const title = HEALTH_LABELS[correction.issue]}
            {@const description = `fix ${index + 1} for ${title}, ${correctionValue(correction)}`}
            <li>
              <div class="batch-row">
                <div>
                  <strong>{title}</strong>
                  <p class="fix-status">
                    {correction.spoolKeys.size} {correction.spoolKeys.size === 1 ? "record" : "records"}
                    · {correctionValue(correction)}
                  </p>
                </div>
                <div class="button-row">
                  <ButtonRoot class="button secondary" disabled={disabled || adding || editingId !== null} focusableWhenDisabled={editingId !== null && !disabled && !adding} aria-expanded={onPreview ? undefined : editingId === correction.id} aria-label={`Edit ${description}`} onclick={(event) => editFix(correction, event.currentTarget)}>Edit</ButtonRoot>
                  <ButtonRoot class="button secondary" disabled={disabled || editingId === correction.id} aria-label={`Remove ${description}`} onclick={(event) => remove(correction, event.currentTarget)}>Remove</ButtonRoot>
                </div>
              </div>
              {#if !onPreview && editingId === correction.id}
                {@render editor()}
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
{/snippet}

{#if onPreview}
  <Collapsible.Root class="bulk-fixes" bind:open={opened}>
    <Collapsible.Trigger class="bulk-fixes-trigger">Fix multiple spools</Collapsible.Trigger>
    <Collapsible.Panel>
      {#if opened}
        {@render editor()}
        {@render stagedBatch()}
      {/if}
    </Collapsible.Panel>
  </Collapsible.Root>
{:else}
  {@render stagedBatch()}
{/if}

<style>
  :global(.bulk-fixes) { margin-block: 20px; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); }
  :global(.bulk-fixes-trigger) { display: flex; width: 100%; text-align: start; border: 0; background: transparent; padding: 14px 18px; color: var(--accent-text); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .fix-form { display: grid; justify-items: start; gap: 12px; padding: 0 18px 18px; }
  .fix-toolbar { width: 100%; display: flex; flex-wrap: wrap; align-items: end; gap: 10px 14px; }
  .field { min-width: 0; display: grid; flex: 1 1 220px; gap: 4px; font-size: 13px; font-weight: 650; }
  .field :is(select, input) { min-height: 42px; width: 100%; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 10px; }
  .fix-records { width: 100%; max-block-size: 20rem; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; border-block-start: 1px solid var(--line); }
  .record { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; min-height: 52px; gap: 12px; border-block-end: 1px solid var(--line); padding: 8px; font-size: 13px; cursor: pointer; }
  .record:hover { background: var(--accent-soft); }
  .record input { width: 16px; height: 16px; accent-color: var(--accent); }
  .record :is(small, strong) { display: block; overflow-wrap: anywhere; }
  .record small, .fix-status { color: var(--muted); font-size: 13px; }
  :global(.button[aria-disabled="true"]) { cursor: not-allowed; opacity: .5; }
  :global(.button.secondary[aria-disabled="true"]:hover) { background: var(--paper); }
  .fix-batch { border-block-start: 1px solid var(--line); margin-inline: 18px; padding-block: 14px; }
  .fix-batch.preview-batch { margin: 16px 0; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
  .fix-form.preview-editor { margin-block: 4px 12px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; }
  .batch-heading, .batch-row { display:flex; align-items:center; justify-content:space-between; gap: 8px 16px; flex-wrap:wrap; }
  .batch-heading h2 { font-weight:700; }
  .batch-row { border-block-start:1px solid var(--line); padding-block:8px; margin-block-start:8px; overflow-wrap:anywhere; font-size:13px; }
  @media (max-width: 440px) {
    .fix-form { padding-inline: 12px; }
    .fix-batch { margin-inline: 12px; }
    .record { gap: 8px; }
  }
</style>
