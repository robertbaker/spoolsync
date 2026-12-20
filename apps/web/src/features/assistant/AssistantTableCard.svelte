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
    <button
      type="button"
      class="secondary-btn"
      onclick={() => download()}
    >
      CSV
    </button>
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
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .table-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.55rem 0.7rem;
    border-block-end: 1px solid var(--line);
  }
  .table-head h4 {
    margin: 0;
    font-size: 0.82rem;
  }
  .table-head small {
    color: var(--muted);
    font-size: 0.72rem;
  }
  .table-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .table-more {
    padding: 0.35rem 0.7rem;
    font-size: 0.72rem;
    color: var(--muted);
    border-block-start: 1px solid var(--line);
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 0.75rem;
  }
  th,
  td {
    padding: 0.35rem 0.55rem;
    border-block-end: 1px solid var(--line);
    text-align: start;
    white-space: nowrap;
  }
  .secondary-btn {
    border-radius: 10px;
    corner-shape: squircle;
    cursor: pointer;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    min-block-size: 36px;
    padding: 0 0.85rem;
  }
</style>
