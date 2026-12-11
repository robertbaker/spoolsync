<script lang="ts">
  import { tick } from "svelte";
  import { changeParts, FIELD_LABELS, type PlannedUpdate } from "@spoolsync/core/core/compare";
  import type { ComparableField } from "@spoolsync/core/core/model";
  import { filterRollbackChanges } from "../lib/history-rollback";
  import { describeRestoreField, rollbackSpoolTitle } from "../lib/rollback-presentation";
  import type { SelectionDirection } from "../lib/rollback-selection-history";

  let { changes, selected, disabled, canUndo, canRedo, selectionMessage, onSelect, onRestoreSelection }: {
    changes: readonly PlannedUpdate[];
    selected: ReadonlySet<string>;
    disabled: boolean;
    canUndo: boolean;
    canRedo: boolean;
    selectionMessage: string;
    onSelect: (keys: readonly string[], include: boolean) => void;
    onRestoreSelection: (direction: SelectionDirection) => boolean;
  } = $props();

  let search = $state("");
  let field = $state<ComparableField | "">("");
  let selectedOnly = $state(false);
  let searchInput = $state<HTMLInputElement>();
  let selectedViewButton = $state<HTMLButtonElement>();
  let restoreList = $state<HTMLUListElement>();
  let selectionPanel = $state<HTMLDivElement>();
  const fields = $derived([...new Set(changes.flatMap((change) => change.changes.map((item) => item.field)))]
    .toSorted((a, b) => FIELD_LABELS[a].localeCompare(FIELD_LABELS[b])));
  const activeField = $derived(field && fields.includes(field) ? field : "");
  const filtered = $derived(Boolean(search.trim() || activeField));
  const matching = $derived(filterRollbackChanges(changes, search, activeField));
  const display = $derived(selectedOnly ? filterRollbackChanges(changes, "", "", selected) : matching);
  const matchingKeys = $derived(matching.flatMap(({ items }) => items.map(({ key }) => key)));
  const matchingSelected = $derived(matchingKeys.filter((key) => selected.has(key)).length);
  const eligibleKeys = $derived(new Set(changes.flatMap(changeParts).map(({ key }) => key)));
  const selectedOutside = $derived(selected.intersection(eligibleKeys).size - matchingSelected);
  const canSelectMatching = $derived(!disabled && matchingSelected < matchingKeys.length);
  const canDeselectMatching = $derived(!disabled && matchingSelected > 0);

  function clearFilters(): void {
    search = "";
    field = "";
    searchInput?.focus();
  }

  function selectionShortcut(event: KeyboardEvent): void {
    if (disabled || event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target;
    if (!(target instanceof HTMLButtonElement || (target instanceof HTMLInputElement && target.type === "checkbox"))) return;
    if (!selectionPanel?.contains(target)) return;
    const key = event.key.toLowerCase();
    const direction = key === "z" ? (event.shiftKey ? "redo" : "undo") :
      key === "y" && event.ctrlKey && !event.shiftKey ? "redo" : null;
    if (!direction || !onRestoreSelection(direction)) return;
    event.preventDefault();
    if (selectedOnly && target instanceof HTMLInputElement) void keepSelectionFocus(target);
  }

  async function keepSelectionFocus(input: HTMLInputElement): Promise<void> {
    const controls = [...restoreList?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? []];
    const index = controls.indexOf(input);
    await tick();
    if (input.isConnected) return;
    const remaining = restoreList?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    (remaining?.[index] ?? remaining?.[remaining.length - 1] ?? selectedViewButton)?.focus();
  }

  function selectFields(keys: readonly string[], input: HTMLInputElement): void {
    onSelect(keys, input.checked);
    if (selectedOnly) void keepSelectionFocus(input);
  }

</script>

<svelte:window onkeydown={selectionShortcut} />

<div class="selection-panel" bind:this={selectionPanel}>
<div class="button-row">
  <button
    class="button secondary"
    type="button"
    bind:this={selectedViewButton}
    aria-pressed={selectedOnly}
    {disabled}
    onclick={() => selectedOnly = !selectedOnly}
  >Selected only</button>
</div>
<div class="button-row" role="group" aria-label="Selection history">
  <button class="button secondary" type="button" aria-disabled={disabled || !canUndo} aria-keyshortcuts="Control+Z Meta+Z" onclick={() => onRestoreSelection("undo")}>Undo selection</button>
  <button class="button secondary" type="button" aria-disabled={disabled || !canRedo} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y" onclick={() => onRestoreSelection("redo")}>Redo selection</button>
</div>
<p class="filter-status history-message" role="status">{selectionMessage}</p>
{#if !selectedOnly}
<div class="filters">
  <label>
    <span>Search spools</span>
    <input type="search" bind:this={searchInput} bind:value={search} placeholder="Name or spool ID" {disabled} />
  </label>
  <label>
    <span>Field</span>
    <select value={activeField} onchange={(event) => field = fields.find((option) => option === event.currentTarget.value) ?? ""} {disabled}>
      <option value="">All fields</option>
      {#each fields as option (option)}
        <option value={option}>{FIELD_LABELS[option]}</option>
      {/each}
    </select>
  </label>
  {#if filtered}
    <button class="button secondary" type="button" {disabled} onclick={clearFilters}>Clear filters</button>
  {/if}
</div>
<div class="button-row" role="group" aria-label="Restore selection">
  <button class="button secondary" type="button" aria-disabled={!canSelectMatching} onclick={() => canSelectMatching && onSelect(matchingKeys, true)}>{filtered ? `Select all matching (${matchingKeys.length})` : "Select all fields"}</button>
  <button class="button secondary" type="button" aria-disabled={!canDeselectMatching} onclick={() => canDeselectMatching && onSelect(matchingKeys, false)}>{filtered ? `Deselect matching (${matchingSelected})` : "Clear selection"}</button>
</div>
{#if filtered}
  <p class="filter-status" role="status">{matchingKeys.length} {matchingKeys.length === 1 ? "matching change" : "matching changes"} · {selectedOutside} selected outside filters</p>
{/if}
{/if}
{#if display.length}
<ul class="restore-list" aria-label={selectedOnly ? "Selected restore changes" : "Available restore changes"} bind:this={restoreList}>
  {#each display as change (change.groupId)}
    {@const keys = change.items.map(({ key }) => key)}
    {@const included = keys.filter((key) => selected.has(key)).length}
    {@const title = rollbackSpoolTitle(change.spool)}
    {@const scope = selectedOnly ? "selected" : activeField ? "matching" : "all"}
    <li>
      <fieldset {disabled}>
        <legend>{title}</legend>
        <label class="spool-choice">
          <input type="checkbox" checked={included === keys.length} indeterminate={included > 0 && included < keys.length} onchange={(event) => selectFields(keys, event.currentTarget)} aria-label={selectedOnly ? `Selected fields for ${title}` : `Select ${scope} fields for ${title}`} />
          <span>{selectedOnly ? "Selected fields" : activeField ? "Matching fields" : "All fields"} · {included} of {keys.length} selected</span>
        </label>
        <ul>
          {#each change.items as item (item.key)}
            <li>
              <label>
                <input type="checkbox" checked={selected.has(item.key)} onchange={(event) => selectFields([item.key], event.currentTarget)} />
                <span>{describeRestoreField(item)}</span>
              </label>
            </li>
          {/each}
        </ul>
      </fieldset>
    </li>
  {/each}
</ul>
{:else}
  <p class="filter-status">{selectedOnly ? "No changes selected. Turn off Selected only to choose changes." : "No restore changes match these filters."}</p>
{/if}
</div>

<style>
  .selection-panel { display: grid; gap: 8px; }
  .history-message:empty { margin-block: -4px; }
  .restore-list { display: grid; gap: 8px; max-block-size: 22rem; overflow: auto; scrollbar-gutter: stable; }
  .restore-list > li { border-block-end: 1px solid var(--line); padding-block: 6px; }
  fieldset { min-inline-size: 0; }
  legend { font-weight: 650; overflow-wrap: anywhere; }
  .restore-list label { display: flex; gap: 10px; align-items: flex-start; padding: 9px 8px; min-block-size: 36px; overflow-wrap: anywhere; cursor: pointer; }
  .restore-list label:hover { background: var(--accent-soft); }
  li li { margin-inline-start: 16px; }
  input[type="checkbox"] { flex: none; inline-size: 16px; block-size: 16px; margin-block-start: 2px; accent-color: var(--accent); }
  .spool-choice { font-weight: 600; }
  .filters { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
  .filters label { display: grid; gap: 4px; min-inline-size: 0; flex: 1 1 160px; font-size: 13px; font-weight: 650; }
  .filters :is(input, select) { inline-size: 100%; min-block-size: 42px; padding-inline: 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
  .filter-status { color: var(--muted); font-size: 13px; }
  .button[aria-disabled="true"] { cursor: not-allowed; opacity: .5; }
  .button.secondary[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
</style>
