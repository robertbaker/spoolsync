<script lang="ts">
  import { fieldLabel, tr } from "../../i18n";
  import { tick } from "svelte";
  import { changeParts, type PlannedUpdate } from "@spoolsync/core/core/compare";
  import type { ComparableField } from "@spoolsync/core/core/model";
  import { filterRollbackChanges } from "@spoolsync/core/workflow";
  import { describeRestoreField, rollbackSpoolTitle } from "./rollback-presentation";
  import type { SelectionDirection } from "@spoolsync/core/workflow";
  import SelectionHistoryControls from "../selection/SelectionHistoryControls.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import ToggleButton from "../../components/ToggleButton.svelte";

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
    .toSorted((a, b) => fieldLabel(a).localeCompare(fieldLabel(b))));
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
  <ToggleButton
    label={tr("app.rb.selectedOnly")}
    bind:button={selectedViewButton}
    pressed={selectedOnly}
    {disabled}
    onclick={() => selectedOnly = !selectedOnly}
  />
</div>
<SelectionHistoryControls canUndo={!disabled && canUndo} canRedo={!disabled && canRedo}
  onRestore={onRestoreSelection} />
<p class="filter-status history-message" role="status">{selectionMessage}</p>
{#if !selectedOnly}
<div class="filters">
  <label>
    <span>{tr("app.rb.searchSpools")}</span>
    <input type="search" enterkeyhint="search" autocomplete="off" bind:this={searchInput} bind:value={search} placeholder={tr("app.rb.searchPlaceholder")} {disabled}
      onkeydown={(event) => { if (event.key === "Escape" && search) { event.preventDefault(); search = ""; } }} />
  </label>
  <label>
    <span>{tr("app.rb.field")}</span>
    <select value={activeField} onchange={(event) => field = fields.find((option) => option === event.currentTarget.value) ?? ""} {disabled}>
      <option value="">{tr("app.rb.allFields")}</option>
      {#each fields as option (option)}
        <option value={option}>{fieldLabel(option)}</option>
      {/each}
    </select>
  </label>
  {#if filtered}
    <ButtonRoot class="button secondary" {disabled} onclick={clearFilters}>{tr("app.rb.clearFilters")}</ButtonRoot>
  {/if}
</div>
<div class="button-row" role="group" aria-label={tr("app.rb.restoreSelection")}>
  <ButtonRoot class="button secondary" disabled={!canSelectMatching} focusableWhenDisabled onclick={() => canSelectMatching && onSelect(matchingKeys, true)}>{filtered ? tr("app.rb.selectMatching", { count: matchingKeys.length }) : tr("app.rb.selectAllFields")}</ButtonRoot>
  <ButtonRoot class="button secondary" disabled={!canDeselectMatching} focusableWhenDisabled onclick={() => canDeselectMatching && onSelect(matchingKeys, false)}>{filtered ? tr("app.rb.deselectMatching", { count: matchingSelected }) : tr("app.rb.clearSelection")}</ButtonRoot>
</div>
{#if filtered}
  <p class="filter-status" role="status">{tr("app.rb.matchingStatus", { count: matchingKeys.length, outside: selectedOutside })}</p>
{/if}
{/if}
{#if display.length}
<ul class="restore-list" aria-label={selectedOnly ? tr("app.rb.listSelected") : tr("app.rb.listAvailable")} bind:this={restoreList}>
  {#each display as change (change.groupId)}
    {@const keys = change.items.map(({ key }) => key)}
    {@const included = keys.filter((key) => selected.has(key)).length}
    {@const title = rollbackSpoolTitle(change.spool)}
    {@const scope = selectedOnly ? "selected" : activeField ? "matching" : "all"}
    <li>
      <fieldset {disabled}>
        <legend>{title}</legend>
        <label class="spool-choice">
          <input type="checkbox" checked={included === keys.length} indeterminate={included > 0 && included < keys.length} onchange={(event) => selectFields(keys, event.currentTarget)} aria-label={selectedOnly ? tr("app.rb.selectedFor", { title }) : tr(scope === "matching" ? "app.rb.selectMatchingFor" : "app.rb.selectAllFor", { title })} />
          <span>{tr(`app.rb.scope.${scope}`, { included, total: keys.length })}</span>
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
  <p class="filter-status">{selectedOnly ? tr("app.rb.noneSelected") : tr("app.rb.noneMatch")}</p>
{/if}
</div>

<style>
  .selection-panel { display: grid; gap: 8px; }
  .history-message:empty { margin-block: -4px; }
  .restore-list { display: grid; gap: 8px; max-block-size: 22rem; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
  .restore-list > li { border-block-end: 1px solid var(--line); padding-block: 6px; }
  fieldset { min-inline-size: 0; }
  legend { font-weight: 650; overflow-wrap: anywhere; }
  .restore-list label { display: flex; gap: 10px; align-items: flex-start; padding: 10px 8px; min-block-size: 44px; border-radius: 6px; overflow-wrap: anywhere; cursor: pointer; }
  .restore-list label:hover, .restore-list label:has(:focus-visible) { background: var(--accent-soft); }
  input[type="checkbox"]:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .filters :is(input, select):focus-visible { outline: 2px solid var(--primary); outline-offset: 1px; }
  li li { margin-inline-start: 16px; }
  input[type="checkbox"] { flex: none; inline-size: 16px; block-size: 16px; margin-block-start: 2px; accent-color: var(--accent); }
  .spool-choice { font-weight: 600; }
  .filters { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
  .filters label { display: grid; gap: 4px; min-inline-size: 0; flex: 1 1 160px; font-size: 13px; font-weight: 650; }
  .filters :is(input, select) { inline-size: 100%; min-block-size: 42px; padding-block: 0.45rem; padding-inline-start: 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
  .filters input { padding-inline-end: 10px; }
  .filter-status { color: var(--muted); font-size: 13px; }
  :global(.button[aria-disabled="true"]) { cursor: not-allowed; opacity: .5; }
</style>
