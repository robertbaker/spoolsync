<script lang="ts">
  import { changeParts, type PlannedUpdate } from "@spoolsync/core/core/compare";
  import type { ComparableField } from "@spoolsync/core/core/model";
  import { filterRollbackChanges } from "@spoolsync/core/workflow";
  import type { SelectionDirection } from "@spoolsync/core/workflow";
  import { tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { fieldLabel, tr } from "../../i18n";
  import SelectionHistoryControls from "../selection/SelectionHistoryControls.svelte";
  import { describeRestoreField, rollbackSpoolTitle } from "./rollback-presentation";

  let {
    changes,
    selected,
    disabled,
    canUndo,
    canRedo,
    selectionMessage,
    onSelect,
    onRestoreSelection,
  }: {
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
  const fields = $derived(
    [...new Set(changes.flatMap((change) => change.changes.map((item) => item.field)))].toSorted(
      (a, b) => fieldLabel(a).localeCompare(fieldLabel(b)),
    ),
  );
  const activeField = $derived(field && fields.includes(field) ? field : "");
  const filtered = $derived(Boolean(search.trim() || activeField));
  const matching = $derived(filterRollbackChanges(changes, search, activeField));
  const display = $derived(
    selectedOnly ? filterRollbackChanges(changes, "", "", selected) : matching,
  );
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
    if (disabled || event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey))
      return;
    const target = event.target;
    if (!(
      target instanceof HTMLButtonElement ||
      (target instanceof HTMLInputElement && target.type === "checkbox")
    ))
      return;
    if (!selectionPanel?.contains(target)) return;
    const key = event.key.toLowerCase();
    const direction =
      key === "z"
        ? event.shiftKey
          ? "redo"
          : "undo"
        : key === "y" && event.ctrlKey && !event.shiftKey
          ? "redo"
          : null;
    if (!direction || !onRestoreSelection(direction)) return;
    event.preventDefault();
    if (selectedOnly && target instanceof HTMLInputElement) void keepSelectionFocus(target);
  }

  async function keepSelectionFocus(input: HTMLInputElement): Promise<void> {
    const controls = [
      ...(restoreList?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? []),
    ];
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
      onclick={() => (selectedOnly = !selectedOnly)}
    />
  </div>
  <SelectionHistoryControls
    canUndo={!disabled && canUndo}
    canRedo={!disabled && canRedo}
    onRestore={onRestoreSelection}
  />
  <p class="filter-status history-message" role="status">{selectionMessage}</p>
  {#if !selectedOnly}
    <div class="filters">
      <label>
        <span>{tr("app.rb.searchSpools")}</span>
        <input
          type="search"
          enterkeyhint="search"
          autocomplete="off"
          bind:this={searchInput}
          bind:value={search}
          placeholder={tr("app.rb.searchPlaceholder")}
          {disabled}
          onkeydown={(event) => {
            if (event.key === "Escape" && search) {
              event.preventDefault();
              search = "";
            }
          }}
        />
      </label>
      <label>
        <span>{tr("app.rb.field")}</span>
        <select
          value={activeField}
          onchange={(event) =>
            (field = fields.find((option) => option === event.currentTarget.value) ?? "")
          }
          {disabled}
        >
          <option value="">{tr("app.rb.allFields")}</option>
          {#each fields as option (option)}
            <option value={option}>{fieldLabel(option)}</option>
          {/each}
        </select>
      </label>
      {#if filtered}
        <ButtonRoot class="button secondary" {disabled} onclick={clearFilters}>
          {tr("app.rb.clearFilters")}
        </ButtonRoot>
      {/if}
    </div>
    <div class="button-row" role="group" aria-label={tr("app.rb.restoreSelection")}>
      <ButtonRoot
        class="button secondary"
        disabled={!canSelectMatching}
        focusableWhenDisabled
        onclick={() => canSelectMatching && onSelect(matchingKeys, true)}
      >
        {filtered
          ? tr("app.rb.selectMatching", { count: matchingKeys.length })
          : tr("app.rb.selectAllFields")}
      </ButtonRoot>
      <ButtonRoot
        class="button secondary"
        disabled={!canDeselectMatching}
        focusableWhenDisabled
        onclick={() => canDeselectMatching && onSelect(matchingKeys, false)}
      >
        {filtered
          ? tr("app.rb.deselectMatching", { count: matchingSelected })
          : tr("app.rb.clearSelection")}
      </ButtonRoot>
    </div>
    {#if filtered}
      <p class="filter-status" role="status">
        {tr("app.rb.matchingStatus", { count: matchingKeys.length, outside: selectedOutside })}
      </p>
    {/if}
  {/if}
  {#if display.length}
    <ul
      class="restore-list"
      aria-label={selectedOnly ? tr("app.rb.listSelected") : tr("app.rb.listAvailable")}
      bind:this={restoreList}
    >
      {#each display as change (change.groupId)}
        {@const keys = change.items.map(({ key }) => key)}
        {@const included = keys.filter((key) => selected.has(key)).length}
        {@const title = rollbackSpoolTitle(change.spool)}
        {@const scope = selectedOnly ? "selected" : activeField ? "matching" : "all"}
        <li>
          <fieldset {disabled}>
            <legend>{title}</legend>
            <label class="spool-choice">
              <input
                type="checkbox"
                checked={included === keys.length}
                indeterminate={included > 0 && included < keys.length}
                onchange={(event) => selectFields(keys, event.currentTarget)}
                aria-label={
                  selectedOnly
                    ? tr("app.rb.selectedFor", { title })
                    : tr(
                        scope === "matching" ? "app.rb.selectMatchingFor" : "app.rb.selectAllFor",
                        { title },
                      )
                }
              />
              <span>{tr(`app.rb.scope.${scope}`, { included, total: keys.length })}</span>
            </label>
            <ul>
              {#each change.items as item (item.key)}
                <li>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(item.key)}
                      onchange={(event) => selectFields([item.key], event.currentTarget)}
                    />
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
  .selection-panel {
    display: grid;
    gap: 0.625rem;
  }
  .button-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .history-message:empty {
    margin-block: -0.375rem;
  }
  .restore-list {
    list-style: none;
    margin: 0;
    padding: 0.375rem;
    display: grid;
    gap: 0.5rem;
    max-block-size: 22rem;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-sunken);
  }
  .restore-list > li {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    padding: 0.625rem 0.75rem;
    box-shadow: var(--shadow-xs);
    transition: border-color 140ms var(--ease-out);
  }
  .restore-list > li:hover {
    border-color: var(--line-strong);
  }
  .restore-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.125rem;
  }
  fieldset {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-block-end: 0.2rem;
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 660;
    overflow-wrap: anywhere;
  }
  .restore-list label {
    display: flex;
    gap: 0.625rem;
    align-items: flex-start;
    padding: 0.5rem 0.6rem;
    min-block-size: 2.75rem;
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: background-color 140ms var(--ease-out);
  }
  .restore-list label:hover,
  .restore-list label:has(:focus-visible) {
    background: var(--accent-soft);
  }
  input[type="checkbox"]:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
    border-radius: 3px;
  }
  .filters :is(input, select):hover {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  .filters :is(input, select):focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  li li {
    margin-inline-start: 1.25rem;
  }
  input[type="checkbox"] {
    flex: none;
    inline-size: 1rem;
    block-size: 1rem;
    margin-block-start: 0.15rem;
    accent-color: var(--primary);
  }
  .spool-choice {
    color: var(--ink);
    font-weight: 620;
    border-block-end: 1px dashed var(--line);
    margin-block-end: 0.25rem;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.625rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  .filters label {
    display: grid;
    gap: 0.3rem;
    min-inline-size: 0;
    flex: 1 1 160px;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 640;
  }
  .filters :is(input, select) {
    inline-size: 100%;
    min-block-size: 2.625rem;
    padding-block: 0.45rem;
    padding-inline-start: 0.7rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background-color: var(--paper);
    color: var(--ink);
    font-size: 0.875rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .filters input {
    padding-inline-end: 0.7rem;
  }
  .filter-status {
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  :global(.button[aria-disabled="true"]) {
    cursor: not-allowed;
    opacity: 0.5;
  }
  @media (prefers-reduced-motion: reduce) {
    .restore-list > li,
    .restore-list label,
    .filters :is(input, select) {
      transition: none;
    }
  }
</style>
