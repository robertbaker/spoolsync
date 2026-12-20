<script lang="ts">
  import { tr } from "../../i18n";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";

  import type { ChartFormat } from "./charts";
  import { spoolLabel, type WatchedRow } from "./panels";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

  let { rows, absent, format, onUnwatch }: {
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
    {dropped
      ? tr("app.ins.watch.dropped", { count: dropped })
      : tr("app.ins.watch.none")}
  </p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="table-scroll" role="region" aria-label={tr("app.ins.watch.table")} tabindex="0">
    <table>
      <caption class="visually-hidden">{tr("app.ins.watch.table")}</caption>
      <thead>
        <tr><th scope="col">{tr("app.ins.col.spool")}</th><th scope="col">{tr("app.ins.col.service")}</th><th scope="col">{tr("app.ins.col.remaining")}</th><th scope="col">{tr("app.ins.col.since")}</th><th scope="col"><span class="visually-hidden">{tr("app.ins.col.actions")}</span></th></tr>
      </thead>
      <tbody>
        {#each rows as row (row.key)}
          <tr class:dropped={row.drop}>
            <th scope="row"><a class="spool-link" href={`#/workshop?spool=${encodeURIComponent(row.key)}`}>{spoolLabel(row.spool)}</a></th>
            <td>{SOURCE_LABELS[row.spool.source]}</td>
            <td class="number">{row.spool.remainingWeight === null ? tr("app.ins.unknown") : format.weight(row.spool.remainingWeight)}</td>
            <td class:drop-text={row.drop}>{row.drop ? tr("app.ins.dropped", { weight: format.weight(-row.drop.delta) }) : tr("app.ins.noDrop")}</td>
            <td><ButtonRoot class="text-button" aria-label={tr("app.ins.unwatchLabel", { spool: spoolLabel(row.spool) })} onclick={() => onUnwatch(row.key)}>{tr("app.ins.unwatch")}</ButtonRoot></td>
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
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .table-scroll { overflow-x: auto; overscroll-behavior-x: contain; margin-block-start: 8px; }
  table { inline-size: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 6px 12px 6px 0; text-align: start; vertical-align: baseline; }
  thead th { color: var(--muted); font-size: 12px; font-weight: 600; }
  tbody tr { border-block-start: 1px solid var(--line); }
  tbody th { font-weight: 600; overflow-wrap: anywhere; }
  .spool-link { color: inherit; text-decoration: none; }
  .spool-link:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
  .number { font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.dropped { background: color-mix(in oklab, var(--warning) 10%, transparent); }
  .drop-text { color: color-mix(in oklab, var(--warning) 72%, var(--ink)); font-weight: 650; }
  :global(.text-button) { border: 0; background: none; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; min-block-size: 32px; text-decoration: underline; text-underline-offset: 3px; }
  :global(.text-button:hover) { text-decoration-thickness: 2px; }
  :global(.text-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
