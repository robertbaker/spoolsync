<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import type { ChartFormat } from "./charts";
  import { spoolLabel, type WatchedRow } from "./panels";

  let {
    rows,
    absent,
    format,
    onUnwatch,
  }: {
    rows: readonly WatchedRow[];
    absent: number;
    format: ChartFormat;
    onUnwatch: (key: string) => void;
  } = $props();

  const dropped = $derived(rows.filter((row) => row.drop).length);
</script>

<h2 class="section-heading" id="insights-watchlist-title">{tr("app.ins.watch.title")}</h2>
{#if rows.length}
  <p class="note">
    {dropped ? tr("app.ins.watch.dropped", { count: dropped }) : tr("app.ins.watch.none")}
  </p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="table-scroll" role="region" aria-label={tr("app.ins.watch.table")} tabindex="0">
    <table>
      <caption class="visually-hidden">
        {tr("app.ins.watch.table")}
      </caption>
      <thead>
        <tr>
          <th scope="col">{tr("app.ins.col.spool")}</th>
          <th scope="col">{tr("app.ins.col.service")}</th>
          <th scope="col">{tr("app.ins.col.remaining")}</th>
          <th scope="col">{tr("app.ins.col.since")}</th>
          <th scope="col"><span class="visually-hidden">{tr("app.ins.col.actions")}</span></th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.key)}
          <tr class:dropped={row.drop}>
            <th scope="row">
              <a class="spool-link" href={`#/workshop?spool=${encodeURIComponent(row.key)}`}>
                {spoolLabel(row.spool)}
              </a>
            </th>
            <td>{SOURCE_LABELS[row.spool.source]}</td>
            <td class="number">
              {row.spool.remainingWeight === null
                ? tr("app.ins.unknown")
                : format.weight(row.spool.remainingWeight)}
            </td>
            <td class:drop-text={row.drop}>
              {row.drop
                ? tr("app.ins.dropped", { weight: format.weight(-row.drop.delta) })
                : tr("app.ins.noDrop")}
            </td>
            <td>
              <ButtonRoot
                class="text-button"
                aria-label={tr("app.ins.unwatchLabel", { spool: spoolLabel(row.spool) })}
                onclick={() => onUnwatch(row.key)}
              >
                {tr("app.ins.unwatch")}
              </ButtonRoot>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  <p class="note">
    {tr("app.ins.watch.hint")}
  </p>
{/if}
{#if absent > 0}
  <p class="note">{tr("app.ins.watch.absent", { count: absent })}</p>
{/if}

<style>
  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .table-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    margin-block-start: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
  }
  .table-scroll:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th,
  td {
    padding: 9px 14px;
    text-align: start;
    vertical-align: middle;
  }
  thead th {
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  tbody tr {
    border-block-start: 1px solid var(--line);
    transition: background-color 120ms var(--ease-out);
  }
  tbody tr:hover {
    background: color-mix(in oklab, var(--secondary) 45%, transparent);
  }
  tbody th {
    color: var(--ink);
    font-weight: 620;
    overflow-wrap: anywhere;
  }
  .spool-link {
    color: inherit;
    text-decoration: none;
  }
  .spool-link:hover {
    color: var(--accent-text);
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 3px;
  }
  .spool-link:focus-visible {
    outline: none;
    border-radius: 4px;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .number {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  tr.dropped {
    background: color-mix(in oklab, var(--warning) 9%, transparent);
  }
  .drop-text {
    color: color-mix(in oklab, var(--warning) 80%, var(--ink));
    font-weight: 660;
    font-variant-numeric: tabular-nums;
  }
  :global(.text-button) {
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    font-weight: 660;
    padding: 5px 6px;
    min-block-size: 32px;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  :global(.text-button:hover) {
    text-decoration-thickness: 2px;
  }
  :global(.text-button:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
</style>
