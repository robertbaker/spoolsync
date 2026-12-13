<script lang="ts">
  import { REQUIRED_COLUMNS, TABLE_COLUMNS, type TableColumn } from "~/lib/table-columns";
  import { columnLabel } from "../lib/inventory-table";
  import { tr } from "../lib/i18n";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { columns, onChange }: {
    columns: readonly TableColumn[];
    onChange: (columns: readonly TableColumn[]) => void;
  } = $props();

  let details = $state<HTMLDetailsElement>();
  let summary = $state<HTMLElement>();

  function toggle(column: TableColumn, checked: boolean): void {
    onChange(TABLE_COLUMNS.filter((candidate) =>
      candidate === column ? checked : columns.includes(candidate) || REQUIRED_COLUMNS.includes(candidate),
    ));
  }

  function closeOnEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !details?.open) return;
    event.stopPropagation();
    details.open = false;
    summary?.focus();
  }

  function closeOnOutsideClick(event: MouseEvent): void {
    if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
  }
</script>

<svelte:document onclick={closeOnOutsideClick} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<details class="column-chooser" bind:this={details} onkeydown={closeOnEscape}>
  <summary class="tool-button" bind:this={summary}>{tr("table.columns")}</summary>
  <div class="column-panel" role="group" aria-label={tr("table.columns.aria")}>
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
    <ButtonRoot class="tool-button" disabled={columns.length === TABLE_COLUMNS.length} onclick={() => onChange(TABLE_COLUMNS)}>{tr("table.columns.reset")}</ButtonRoot>
  </div>
</details>

<style>
  .column-chooser { position:relative; }
  .column-chooser summary { list-style:none; cursor:pointer; }
  .column-chooser summary::-webkit-details-marker { display:none; }
  .column-panel { position:absolute; z-index:20; inset-block-start:calc(100% + 6px); inset-inline-start:0; display:grid; gap:6px; min-inline-size:220px; padding:12px; border:1px solid var(--line); border-radius:10px; corner-shape:squircle; background:var(--paper); box-shadow:0 10px 30px rgb(0 0 0 / .12); }
  .column-panel p { margin:0 0 4px; color:var(--muted); font-size:12.5px; line-height:1.4; }
  .column-option { display:flex; align-items:center; gap:8px; min-block-size:30px; font-size:14px; color:var(--ink); }
  .column-option input { inline-size:16px; block-size:16px; accent-color:var(--primary); }
  .column-option input:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  .tool-button { display:inline-flex; align-items:center; min-block-size:36px; padding:0 12px; border:1px solid var(--line-strong); border-radius:8px; background:var(--canvas); color:var(--ink); font-size:13px; font-weight:600; }
  .tool-button:hover:not(:disabled) { background:var(--secondary); }
  .tool-button:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  .tool-button:disabled { opacity:.55; cursor:not-allowed; }
  @media (max-width:540px) { .column-panel { inset-inline-start:auto; inset-inline-end:0; } }
</style>
