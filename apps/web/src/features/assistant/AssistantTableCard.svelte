<script lang="ts">
  import {
    assistantTableFileName,
    assistantTableToCsv,
    type AssistantTable,
  } from "@spoolsync/core/assistant";

  import { tr } from "../../i18n";

  let { table }: { table: AssistantTable } = $props();

  function download(): void {
    const csv = assistantTableToCsv(table);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = assistantTableFileName(table.title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<div class="table-card">
  <div class="table-head">
    <div>
      <h4>{table.title}</h4>
      <small>{tr("app.ai.rows", { count: table.rows.length })}</small>
    </div>
    <button type="button" class="secondary-btn" onclick={() => download()}>CSV</button>
  </div>
  <div class="table-scroll">
    <table>
      <thead>
        <tr>
          {#each table.columns as col, cIdx (cIdx)}
            <th>{col}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each table.rows.slice(0, 8) as row, idx (idx)}
          <tr>
            {#each row as cell, cIdx (cIdx)}
              <td>{cell ?? ""}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if table.rows.length > 8}
    <div class="table-more">
      {tr("app.ai.firstRows", { count: table.rows.length })}
    </div>
  {/if}
</div>

<style>
  .table-card {
    background: var(--surface-elevated);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    overflow: clip;
    box-shadow: var(--shadow-xs);
  }
  .table-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem 0.8rem;
    background: var(--surface-subtle);
    border-block-end: 1px solid var(--line);
  }
  .table-head h4 {
    margin: 0;
    color: var(--ink);
    font-size: 0.84rem;
    font-weight: 680;
    letter-spacing: -0.015em;
  }
  .table-head small {
    color: var(--muted);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
  }
  .table-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .table-more {
    padding: 0.4rem 0.8rem;
    background: var(--surface-subtle);
    font-size: 0.72rem;
    font-weight: 560;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    border-block-start: 1px solid var(--line);
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.42rem 0.65rem;
    border-block-end: 1px solid var(--line);
    text-align: start;
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-size: 0.7rem;
    font-weight: 680;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    background: color-mix(in oklab, var(--surface-subtle) 55%, var(--surface-elevated));
  }
  tbody tr:hover td {
    background: var(--surface-subtle);
  }
  tbody tr:last-child td {
    border-block-end: 0;
  }
  .secondary-btn {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-elevated);
    color: var(--ink);
    corner-shape: squircle;
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 640;
    min-block-size: 32px;
    padding-inline: 0.7rem;
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  .secondary-btn:hover {
    background: var(--surface-subtle);
    border-color: color-mix(in oklab, var(--ink) 26%, var(--line-strong));
    box-shadow: var(--shadow-sm);
  }
  .secondary-btn:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-xs);
  }
  @media (prefers-reduced-motion: no-preference) {
    .secondary-btn:active {
      scale: 0.96;
    }
  }
</style>
