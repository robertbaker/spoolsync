<script lang="ts">
  import { BULK_EDIT_LIMITS, MAX_EDIT_GRAMS, formatValue } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import {
    HEALTH_CORRECTION_FIELDS,
    healthCorrectionWeightLimit,
    spoolKey,
    type CorrectableHealthIssue,
    type HealthCorrection,
    changeHealthSelection,
    restoreHealthSelection,
    type HealthSelectionStep,
  } from "@spoolsync/core/workflow";
  import {
    stagedAssignments,
    type HealthBatchSnapshot,
    type HistoryDirection,
    type StagedHealthFix,
  } from "@spoolsync/core/workflow";
  import {
    emptySpoolFilters,
    filterSpools,
    hasSpoolFilters,
    type SpoolFilters,
  } from "@spoolsync/core/workflow";
  import { tick, untrack } from "svelte";
  import { on } from "svelte/events";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { healthIssueLabel, tr } from "../../i18n";
  import { spoolTitle } from "../inventory/spool-title";
  import SelectionHistoryControls from "../selection/SelectionHistoryControls.svelte";
  import { readHealthEditor, saveHealthEditor } from "./drafts";
  import HealthBatchHistory from "./HealthBatchHistory.svelte";
  import HealthSpoolFilters from "./HealthSpoolFilters.svelte";

  let {
    options,
    batch,
    draftScope,
    onStage,
    onRemove,
    onRestore,
    onPreview,
    onEditingChange,
    disabled = false,
  }: {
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

  const pageSize = 20;
  const corrections = $derived(batch.fixes);
  const initial = untrack(() => batch);
  const initialScope = untrack(() => draftScope);
  const surface = untrack(() => (onPreview ? "health" : "preview"));
  const draft = readHealthEditor(initialScope, surface);
  const initialEdit = initial.fixes.find(
    (fix) => fix.id === draft?.editingId && fix.issue === draft?.issue,
  );
  let opened = $state(
    draft?.opened ?? Boolean(initial.fixes.length || initial.canUndo || initial.canRedo),
  );
  let issue = $state<CorrectableHealthIssue | undefined>(
    draft?.issue ?? initial.fixes.at(-1)?.issue ?? untrack(() => options.keys().next().value),
  );
  let editingId = $state<number | null>(initialEdit?.id ?? null);
  let adding = $state(draft?.adding ?? false);
  let selected = $state.raw<ReadonlySet<string>>(new Set(draft?.selected));
  let undoSelection = $state.raw<readonly HealthSelectionStep[]>(
    draft?.undo.map(({ keys, action }) => ({ keys: new Set(keys), action })) ?? [],
  );
  let redoSelection = $state.raw<readonly HealthSelectionStep[]>(
    draft?.redo.map(({ keys, action }) => ({ keys: new Set(keys), action })) ?? [],
  );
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
  const rows = $derived(activeIssue ? (options.get(activeIssue) ?? []) : []);
  const assigned = $derived(
    activeIssue
      ? stagedAssignments(corrections, activeIssue, editingId)
      : new Map<string, StagedHealthFix>(),
  );
  const availableRows = $derived(rows.filter((spool) => !assigned.has(spoolKey(spool))));
  const matches = $derived(filterSpools(rows, filters));
  const availableMatches = $derived(matches.filter((spool) => !assigned.has(spoolKey(spool))));
  const matchingKeys = $derived(new Set(availableMatches.map(spoolKey)));
  const selectedRows = $derived(availableRows.filter((spool) => selected.has(spoolKey(spool))));
  const displayRows = $derived(
    selectedOnly
      ? selectedRows
      : [...availableMatches, ...matches.filter((spool) => assigned.has(spoolKey(spool)))],
  );
  const filtered = $derived(hasSpoolFilters(filters));
  const selectedMatchCount = $derived(selected.intersection(matchingKeys).size);
  const hiddenSelectionCount = $derived(selectedRows.length - selectedMatchCount);
  const weightLimit = $derived(healthCorrectionWeightLimit(selectedRows));
  const value = $derived(field === "location" ? location.trim() : grams);
  const staged = $derived(corrections.find((correction) => correction.id === editingId));
  const firstAddableIssue = $derived(
    [...options].find(([choice, candidates]) => {
      const taken = stagedAssignments(corrections, choice, null);
      return candidates.some((spool) => !taken.has(spoolKey(spool)));
    })?.[0],
  );
  const hasValue = $derived(
    typeof value === "number" ? Number.isFinite(value) : value !== undefined && value !== "",
  );
  const canStage = $derived(
    selectedRows.length > 0 &&
      hasValue &&
      (!staged ||
        value !== staged.value ||
        !selected.isSubsetOf(staged.spoolKeys) ||
        selected.size !== staged.spoolKeys.size),
  );

  $effect(() => {
    onEditingChange?.(adding || editingId !== null);
  });

  $effect(() => {
    if (draftScope !== initialScope) return;
    editorSaved = saveHealthEditor(draftScope, surface, {
      opened,
      adding,
      issue,
      editingId,
      selected: [...selected],
      selectedOnly,
      grams: grams ?? undefined,
      location,
      filters,
      undo: undoSelection.map(({ keys, action }) => ({ keys: [...keys], action })),
      redo: redoSelection.map(({ keys, action }) => ({ keys: [...keys], action })),
    });
  });

  function updateFilters(next: SpoolFilters): void {
    filters = next;
    visibleCount = pageSize;
  }

  function loadEditor(
    next: CorrectableHealthIssue,
    correction?: StagedHealthFix,
    keepFilters = false,
  ): void {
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
    changeSelection(new Set(), tr("app.fix.act.clear"));
    selectedViewButton?.focus();
  }

  function changeSelection(next: ReadonlySet<string>, action: string): void {
    const history = { selected, undo: undoSelection, redo: redoSelection };
    const changed = changeHealthSelection(history, next, action);
    if (changed === history) return;
    ({ selected, undo: undoSelection, redo: redoSelection } = changed);
    status = "";
  }

  function restoreSelection(direction: "undo" | "redo"): boolean {
    const history = { selected, undo: undoSelection, redo: redoSelection };
    const restored = restoreHealthSelection(history, direction);
    if (!restored) return false;
    ({ selected, undo: undoSelection, redo: redoSelection } = restored.state);
    status = tr(direction === "undo" ? "app.rev.undid" : "app.rev.redid", {
      action: restored.action,
    });
    return true;
  }

  function selectionShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target;
    if (!(
      target instanceof HTMLButtonElement ||
      (target instanceof HTMLInputElement && target.type === "checkbox")
    ))
      return;
    const key = event.key.toLowerCase();
    const direction =
      key === "z"
        ? event.shiftKey
          ? "redo"
          : "undo"
        : key === "y" && event.ctrlKey && !event.shiftKey
          ? "redo"
          : null;
    if (!direction) return;
    event.preventDefault();
    if (!disabled) restoreSelection(direction);
  }

  $effect(() => {
    return selectionForm ? on(selectionForm, "keydown", selectionShortcut) : undefined;
  });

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
    changeSelection(next, tr(input.checked ? "app.fix.act.select" : "app.fix.act.deselect"));
  }

  async function stage(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (disabled || !activeIssue || !canStage || !hasValue || value === undefined || value === "")
      return;
    const saved = onStage(
      { issue: activeIssue, spoolKeys: new Set(selectedRows.map(spoolKey)), value },
      editingId,
    );
    if (!saved) {
      status = tr("app.fix.changed");
      return;
    }
    const wasEditing = editingId !== null;
    adding = false;
    loadEditor(activeIssue, undefined, true);
    status = tr(wasEditing ? "app.fix.updated" : "app.fix.added");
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
    status = tr("app.fix.removed");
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

{#if !editorSaved}
  <p class="notice" role="status">{tr("app.fix.notSaved")}</p>
{/if}

{#snippet editor()}
  <form
    class="fix-form"
    class:preview-editor={!onPreview}
    aria-label={
      onPreview
        ? undefined
        : adding
          ? tr("app.fix.addLabel")
          : tr("app.fix.editLabel", {
              issue: activeIssue ? healthIssueLabel(activeIssue) : tr("app.fix.stagedFix"),
            })
    }
    bind:this={selectionForm}
    onsubmit={stage}
  >
    {#if onPreview || adding}
      <div class="fix-toolbar">
        <label class="field">
          {tr("app.fix.issue")}
          <select
            bind:this={issueSelect}
            value={activeIssue}
            onchange={(event) => loadEditor(event.currentTarget.value as CorrectableHealthIssue)}
          >
            {#each options.keys() as choice (choice)}
              <option value={choice}>{healthIssueLabel(choice)}</option>
            {/each}
          </select>
        </label>
      </div>
    {/if}
    <div class="button-row">
      <ToggleButton
        label={tr("app.rb.selectedOnly")}
        bind:button={selectedViewButton}
        pressed={selectedOnly}
        onclick={toggleSelectedView}
      />
      <ButtonRoot class="button secondary" disabled={!selectedRows.length} onclick={clearSelection}>
        {tr("app.rb.clearSelection")}
      </ButtonRoot>
    </div>
    <SelectionHistoryControls
      canUndo={Boolean(undoSelection.length)}
      canRedo={Boolean(redoSelection.length)}
      onRestore={restoreSelection}
    />
    {#if !selectedOnly}
      <HealthSpoolFilters {rows} {filters} onChange={updateFilters} />
      <div class="button-row">
        <ButtonRoot
          class="button secondary"
          disabled={matchingKeys.isSubsetOf(selected)}
          focusableWhenDisabled
          onclick={() =>
            changeSelection(
              selected.union(matchingKeys),
              tr(filtered ? "app.fix.act.selectMatching" : "app.fix.act.selectAll"),
            )
          }
        >
          {filtered
            ? tr("app.rb.selectMatching", { count: matchingKeys.size })
            : tr("app.fix.selectAvailable", { count: matchingKeys.size })}
        </ButtonRoot>
        {#if filtered}
          <ButtonRoot
            class="button secondary"
            disabled={!selectedMatchCount}
            focusableWhenDisabled
            onclick={() =>
              changeSelection(selected.difference(matchingKeys), tr("app.fix.act.deselectMatching"))
            }
          >
            {tr("app.rb.deselectMatching", { count: selectedMatchCount })}
          </ButtonRoot>
        {/if}
      </div>
    {/if}
    {#if displayRows.length}
      <ul
        class="fix-records"
        aria-label={selectedOnly ? tr("app.fix.selectedSpools") : tr("app.fix.eligibleSpools")}
      >
        {#each displayRows.slice(0, visibleCount) as spool (spoolKey(spool))}
          {@const assignment = assigned.get(spoolKey(spool))}
          <li>
            <label class="record">
              <input
                type="checkbox"
                checked={selected.has(spoolKey(spool))}
                disabled={Boolean(assignment)}
                onchange={(event) => selectRecord(spool, event.currentTarget)}
              />
              <span>
                <strong>{spoolTitle(spool)}</strong><small>
                  {SOURCE_LABELS[spool.source]} · #{spool.sourceId}
                </small>
                {#if assignment}
                  <small>{tr("app.fix.already", { value: correctionValue(assignment) })}</small>
                {/if}
              </span>
              {#if field}<small>{formatValue(field, spool[field])}</small>{/if}
            </label>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="fix-status">
        {selectedOnly ? tr("app.fix.noneSelected") : tr("app.fix.noneMatch")}
      </p>
    {/if}
    {#if displayRows.length > visibleCount}
      <ButtonRoot class="button secondary" onclick={() => (visibleCount += pageSize)}>
        {tr("app.fix.more")}
      </ButtonRoot>
    {/if}
    <p class="fix-status" role="status">
      {#if selectedOnly}
        {tr("app.fix.selected", { count: selectedRows.length })}
        {#if displayRows.length > visibleCount}
          · {tr("app.fix.showing", { shown: visibleCount, total: displayRows.length })}
        {/if}
      {:else if filtered}
        {`${tr("app.fix.selected", { count: selectedRows.length })} · ${tr("app.fix.available", { count: matchingKeys.size })}`}
        {#if hiddenSelectionCount}· {tr("app.fix.outside", { count: hiddenSelectionCount })}{/if}
      {:else}
        {tr("app.fix.ofAvailable", { selected: selectedRows.length, total: availableRows.length })}
      {/if}
    </p>
    <div class="fix-toolbar">
      {#if field === "location"}
        <label class="field">
          {tr("app.fix.newLocation")}
          <input type="text" bind:value={location} required maxlength={BULK_EDIT_LIMITS.location} />
        </label>
      {:else}
        <label class="field">
          {tr("app.fix.weightEach")}
          <input
            type="number"
            inputmode="decimal"
            bind:value={grams}
            required
            min="0"
            max={weightLimit}
            step="0.1"
            aria-describedby={weightLimit < MAX_EDIT_GRAMS ? "health-weight-limit" : undefined}
          />
        </label>
      {/if}
      <ButtonRoot class="button" type="submit" disabled={!canStage}>
        {staged ? tr("app.fix.update") : tr("app.fix.stage")}
      </ButtonRoot>
      {#if (staged || adding) && activeIssue}
        <ButtonRoot class="button secondary" onclick={cancelEditor}>
          {adding ? tr("app.fix.cancel") : tr("app.fix.cancelEdit")}
        </ButtonRoot>
      {/if}
    </div>
    {#if field === "remainingWeight" && weightLimit < MAX_EDIT_GRAMS}
      <p class="fix-status" id="health-weight-limit">{tr("app.fix.max", { grams: weightLimit })}</p>
    {/if}
    <p class="fix-status" role="status">{status}</p>
  </form>
{/snippet}

{#snippet stagedBatch()}
  {#if corrections.length || batch.canUndo || batch.canRedo}
    <section
      class="fix-batch"
      class:preview-batch={!onPreview}
      aria-labelledby="health-batch-title"
    >
      <div class="batch-heading">
        <div>
          <h2 id="health-batch-title" tabindex="-1" bind:this={batchHeading}>
            {tr("app.fix.batch")}
          </h2>
          <p class="fix-status" role="status">
            {tr("app.fix.count", { count: corrections.length })}
          </p>
        </div>
        {#if onPreview}
          <ButtonRoot class="button" disabled={!corrections.length} onclick={onPreview}>
            {tr("app.fix.preview")}
          </ButtonRoot>
        {:else}
          <ButtonRoot
            class="button secondary"
            aria-expanded={adding}
            disabled={disabled || adding || editingId !== null || !firstAddableIssue}
            focusableWhenDisabled
            onclick={(event) => addFix(event.currentTarget)}
          >
            {tr("app.fix.add")}
          </ButtonRoot>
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
            {@const title = healthIssueLabel(correction.issue)}
            {@const description = tr("app.fix.description", {
              number: index + 1,
              issue: title,
              value: correctionValue(correction),
            })}
            <li>
              <div class="batch-row">
                <div>
                  <strong>{title}</strong>
                  <p class="fix-status">
                    {tr("app.fix.records", { count: correction.spoolKeys.size })}
                    · {correctionValue(correction)}
                  </p>
                </div>
                <div class="button-row">
                  <ButtonRoot
                    class="button secondary"
                    disabled={disabled || adding || editingId !== null}
                    focusableWhenDisabled={editingId !== null && !disabled && !adding}
                    aria-expanded={onPreview ? undefined : editingId === correction.id}
                    aria-label={tr("app.fix.editAria", { description })}
                    onclick={(event) => editFix(correction, event.currentTarget)}
                  >
                    {tr("app.fix.edit")}
                  </ButtonRoot>
                  <ButtonRoot
                    class="button secondary"
                    disabled={disabled || editingId === correction.id}
                    aria-label={tr("app.fix.removeAria", { description })}
                    onclick={(event) => remove(correction, event.currentTarget)}
                  >
                    {tr("app.fix.remove")}
                  </ButtonRoot>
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
    <Collapsible.Trigger class="bulk-fixes-trigger">{tr("app.fix.multiple")}</Collapsible.Trigger>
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
  :global(.bulk-fixes) {
    margin-block: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  :global(.bulk-fixes:hover) {
    border-color: var(--line-strong);
  }
  :global(.bulk-fixes-trigger) {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    text-align: start;
    border: 0;
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: transparent;
    padding: 15px 20px;
    color: var(--accent-text);
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
    cursor: pointer;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.bulk-fixes-trigger)::after {
    content: "+";
    font-size: 18px;
    font-weight: 500;
    color: var(--muted);
    line-height: 1;
  }
  :global(.bulk-fixes-trigger[aria-expanded="true"])::after {
    content: "\2212";
    color: var(--accent-text);
  }
  :global(.bulk-fixes-trigger:hover) {
    background: var(--accent-soft);
  }
  :global(.bulk-fixes-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .fix-form {
    display: grid;
    justify-items: start;
    gap: 12px;
    padding: 4px 20px 20px;
  }
  .fix-toolbar {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 14px;
  }
  .field {
    min-width: 0;
    display: grid;
    flex: 1 1 220px;
    gap: 5px;
    font-size: 13px;
    font-weight: 650;
  }
  .field :is(select, input) {
    min-height: 42px;
    width: 100%;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.45rem;
    padding-inline-start: 11px;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .field input {
    padding-inline-end: 11px;
  }
  .field :is(select, input):hover:not(:disabled) {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  .field :is(select, input):focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .fix-records {
    width: 100%;
    max-block-size: 20rem;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--paper);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .record {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    min-height: 52px;
    gap: 12px;
    border-block-end: 1px solid var(--line);
    padding: 9px 12px;
    font-size: 13px;
    cursor: pointer;
    transition: background-color 130ms var(--ease-out);
  }
  .fix-records li:last-child .record {
    border-block-end: 0;
  }
  .record:hover,
  .record:has(:checked) {
    background: var(--accent-soft);
  }
  .record:has(:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .record:has(:disabled) {
    cursor: default;
    opacity: 0.65;
  }
  .record input {
    width: 16px;
    height: 16px;
    accent-color: var(--accent);
  }
  .record :is(small, strong) {
    display: block;
    overflow-wrap: anywhere;
  }
  .record small,
  .fix-status {
    color: var(--muted);
    font-size: 12.5px;
  }
  :global(.button[aria-disabled="true"]) {
    cursor: not-allowed;
    opacity: 0.5;
  }
  :global(.button.secondary[aria-disabled="true"]:hover) {
    background: var(--paper);
  }
  .fix-batch {
    border-block-start: 1px solid var(--line);
    margin-inline: 20px;
    padding-block: 16px;
  }
  .fix-batch.preview-batch {
    margin: 16px 0;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .fix-form.preview-editor {
    margin-block: 6px 12px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  .fix-batch ul {
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 8px;
  }
  .batch-heading,
  .batch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    flex-wrap: wrap;
  }
  .batch-heading h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .batch-row {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    padding: 10px 14px;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  .batch-row strong {
    display: block;
    font-weight: 680;
  }
  .batch-row .fix-status {
    margin: 2px 0 0;
  }
  @media (max-width: 440px) {
    :global(.bulk-fixes-trigger) {
      padding-inline: 14px;
    }
    .fix-form {
      padding-inline: 12px;
    }
    .fix-batch {
      margin-inline: 12px;
    }
    .record {
      gap: 8px;
      padding-inline: 10px;
    }
  }
</style>
