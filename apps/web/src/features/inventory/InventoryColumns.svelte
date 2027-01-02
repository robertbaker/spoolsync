<script lang="ts">
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import { columnLabel } from "./inventory-table";
  import { REQUIRED_COLUMNS, TABLE_COLUMNS, type TableColumn } from "./table-columns";

  let {
    columns,
    onChange,
  }: {
    columns: readonly TableColumn[];
    onChange: (columns: readonly TableColumn[]) => void;
  } = $props();

  let open = $state(false);
  let root = $state<HTMLDivElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);

  function toggle(column: TableColumn, checked: boolean): void {
    onChange(
      TABLE_COLUMNS.filter((candidate) =>
        candidate === column
          ? checked
          : columns.includes(candidate) || REQUIRED_COLUMNS.includes(candidate),
      ),
    );
  }

  function closeOnEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    open = false;
    trigger?.focus();
  }

  function closeOnOutsideClick(event: MouseEvent): void {
    if (open && event.target instanceof Node && root && !root.contains(event.target)) open = false;
  }
</script>

<svelte:document onclick={closeOnOutsideClick} />

<Collapsible.Root
  class="column-chooser"
  bind:open
  ref={(el) => (root = el)}
  onkeydown={closeOnEscape}
>
  <Collapsible.Trigger class="tool-button" ref={(el) => (trigger = el)}>
    {tr("table.columns")}
  </Collapsible.Trigger>
  <Collapsible.Panel class="column-panel" role="group" aria-label={tr("table.columns.aria")}>
    <p>{tr("app.table.columnsHint")}</p>
    {#each TABLE_COLUMNS as column (column)}
      {@const required = REQUIRED_COLUMNS.includes(column)}
      <label class="column-option">
        <input
          type="checkbox"
          checked={columns.includes(column)}
          disabled={required}
          onchange={(event) => toggle(column, event.currentTarget.checked)}
        />
        {columnLabel(column)}
      </label>
    {/each}
    <ButtonRoot
      class="tool-button"
      disabled={columns.length === TABLE_COLUMNS.length}
      onclick={() => onChange(TABLE_COLUMNS)}
    >
      {tr("table.columns.reset")}
    </ButtonRoot>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.column-chooser) {
    position: relative;
  }
  :global(.column-panel) {
    position: absolute;
    z-index: 20;
    inset-block-start: calc(100% + 6px);
    inset-inline-start: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: 4px 8px;
    inline-size: min(22rem, calc(100vi - 2rem));
    max-block-size: min(70dvb, 30rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-md);
  }
  :global(.column-panel[hidden]) {
    display: none;
  }
  :global(.column-panel) p {
    grid-column: 1 / -1;
    margin: 0 0 4px;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.4;
  }
  .column-option {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 34px;
    padding-inline: 6px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 14px;
    color: var(--ink);
  }
  .column-option:hover:not(:has(:disabled)) {
    background: var(--secondary);
  }
  .column-option:has(:disabled) {
    color: var(--muted);
    cursor: default;
  }
  .column-option input {
    inline-size: 16px;
    block-size: 16px;
    accent-color: var(--primary);
  }
  .column-option input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.column-panel .tool-button) {
    grid-column: 1 / -1;
    justify-content: center;
    margin-block-start: 4px;
  }
  :global(.tool-button:hover:not(:disabled)) {
    background: var(--secondary);
  }
  :global(.tool-button:disabled) {
    opacity: 0.55;
    cursor: not-allowed;
  }
  @media (max-width: 1100px) {
    :global(.column-panel) {
      inset-inline-start: auto;
      inset-inline-end: 0;
    }
  }
  @media (max-width: 540px) {
    :global(.column-panel) {
      inline-size: min(14rem, calc(100vi - 2rem));
    }
  }
</style>
