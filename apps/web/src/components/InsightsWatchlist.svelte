<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";

  import type { ChartFormat } from "../lib/insights-charts";
  import { spoolLabel, type WatchedRow } from "../lib/insights-panels";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { rows, absent, format, onUnwatch }: {
    rows: readonly WatchedRow[];
    absent: number;
    format: ChartFormat;
    onUnwatch: (key: string) => void;
  } = $props();

  const dropped = $derived(rows.filter((row) => row.drop).length);
  const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
</script>

<h2 class="section-heading" id="insights-watchlist-title">Watchlist</h2>
{#if rows.length}
  <p class="note">
    {dropped
      ? `${plural(dropped, "watched spool")} lost weight since the last comparison.`
      : "No watched spool has lost weight since the last comparison."}
  </p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="table-scroll" role="region" aria-label="Watched spools" tabindex="0">
    <table>
      <caption class="visually-hidden">Watched spools</caption>
      <thead>
        <tr><th scope="col">Spool</th><th scope="col">Service</th><th scope="col">Remaining</th><th scope="col">Since last load</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr>
      </thead>
      <tbody>
        {#each rows as row (row.key)}
          <tr class:dropped={row.drop}>
            <th scope="row">{spoolLabel(row.spool)}</th>
            <td>{SOURCE_LABELS[row.spool.source]}</td>
            <td class="number">{row.spool.remainingWeight === null ? "Unknown" : format.weight(row.spool.remainingWeight)}</td>
            <td class:drop-text={row.drop}>{row.drop ? `Dropped ${format.weight(-row.drop.delta)}` : "No drop"}</td>
            <td><ButtonRoot class="text-button" aria-label={`Stop watching ${spoolLabel(row.spool)}`} onclick={() => onUnwatch(row.key)}>Unwatch</ButtonRoot></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  <p class="note">
    Pin spools with Watch in the lists on this screen. Pinned spools that lose weight are highlighted after you
    load their file again.
  </p>
{/if}
{#if absent > 0}
  <p class="note">{plural(absent, "pinned spool")} not loaded right now.</p>
{/if}

<style>
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .table-scroll { overflow-x: auto; margin-block-start: 8px; }
  table { inline-size: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 6px 12px 6px 0; text-align: start; vertical-align: baseline; }
  thead th { color: var(--muted); font-size: 12px; font-weight: 600; }
  tbody tr { border-block-start: 1px solid var(--line); }
  tbody th { font-weight: 600; overflow-wrap: anywhere; }
  .number { font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.dropped { background: color-mix(in oklab, var(--warning) 10%, transparent); }
  .drop-text { color: color-mix(in oklab, var(--warning) 72%, var(--ink)); font-weight: 650; }
  :global(.text-button) { border: 0; background: none; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; text-decoration: underline; text-underline-offset: 3px; }
  :global(.text-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
