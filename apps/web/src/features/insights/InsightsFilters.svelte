<script lang="ts">
  import { tr, trNumber } from "../../i18n";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import { spoolKey } from "@spoolsync/core/workflow";

  import type { ChartFormat } from "./charts";
  import { spoolLabel, type FilterChip, type InsightFilter } from "./panels";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";

  let { chips, active, spools, watched, format, onFilter, onToggleWatch }: {
    chips: readonly FilterChip[];
    active: InsightFilter | null;
    /** The spools passing the active filter. */
    spools: readonly CommonSpool[];
    watched: ReadonlySet<string>;
    format: ChartFormat;
    onFilter: (filter: InsightFilter | null) => void;
    onToggleWatch: (key: string) => void;
  } = $props();

  const PAGE = 25;
  let limit = $state(PAGE);
  const activeChip = $derived(chips.find((chip) => chip.id === active));
  const shown = $derived(spools.slice(0, limit));

  function choose(filter: InsightFilter): void {
    limit = PAGE;
    onFilter(active === filter ? null : filter);
  }
</script>

<h2 class="section-heading" id="insights-filters-title">{tr("app.ins.filters.title")}</h2>
{#if chips.length}
  <p class="note">{tr("app.ins.filters.hint")}</p>
  <ul class="chips" aria-labelledby="insights-filters-title">
    {#each chips as chip (chip.id)}
      <li>
        {#if chip.href}
          <a class="chip" href={chip.href}>{chip.label} <span class="count">{trNumber(chip.count)}</span></a>
        {:else}
          <ToggleRoot class="chip" pressed={active === chip.id} onPressedChange={() => choose(chip.id)}>
            {chip.label} <span class="count">{trNumber(chip.count)}</span>
          </ToggleRoot>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
  <p class="note">{tr("app.ins.filters.none")}</p>
{/if}

{#if activeChip}
  <section class="matches" aria-labelledby="insights-matches-title">
    <div class="matches-heading">
      <h3 id="insights-matches-title">{tr("app.ins.matchesTitle", { label: activeChip.label, count: spools.length })}</h3>
      <ButtonRoot class="text-button" onclick={() => onFilter(null)}>{tr("app.ins.filters.clear")}</ButtonRoot>
    </div>
    <ul class="spools">
      {#each shown as spool (spoolKey(spool))}
        {@const key = spoolKey(spool)}
        <li>
          <span class="spool-name">{spoolLabel(spool)}</span>
          <span class="spool-meta">{[SOURCE_LABELS[spool.source], tr("app.ins.id", { id: spool.sourceId }), spool.remainingWeight === null ? null : tr("app.ins.left", { weight: format.weight(spool.remainingWeight) })].filter(Boolean).join(" · ")}</span>
          <ToggleRoot class="watch" pressed={watched.has(key)} aria-label={tr("app.ins.watchLabel", { spool: spoolLabel(spool) })} onPressedChange={() => onToggleWatch(key)}>
            {watched.has(key) ? tr("app.ins.watching") : tr("app.ins.watch")}
          </ToggleRoot>
        </li>
      {/each}
    </ul>
    {#if spools.length > limit}
      <ButtonRoot class="text-button" onclick={() => (limit += PAGE)}>
        {tr("app.ins.moreOf", { count: Math.min(PAGE, spools.length - limit), remaining: spools.length - limit })}
      </ButtonRoot>
    {/if}
  </section>
{/if}

<style>
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .chips { display: flex; flex-wrap: wrap; flex-wrap: balance; gap: 8px; margin: 12px 0 0; padding: 0; list-style: none; }
  :global(.chip) { display: inline-flex; min-block-size: 34px; align-items: center; gap: 6px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--paper); padding: 4px 12px; color: var(--ink); cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; text-decoration: none; }
  :global(.chip:hover) { border-color: var(--primary); }
  :global(.chip[aria-pressed="true"]) { border-color: var(--primary); background: var(--accent-soft); color: var(--accent-text); }
  :global(.chip:focus-visible), :global(.watch:focus-visible), :global(.text-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  .count { border-radius: 999px; background: var(--secondary); padding: 0 7px; font-size: 12px; font-variant-numeric: tabular-nums; }
  .matches { margin-block-start: 16px; border-block-start: 1px solid var(--line); padding-block-start: 12px; }
  .matches-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
  h3 { margin: 0; font-size: 14px; font-weight: 700; }
  .spools { display: grid; margin: 8px 0 0; padding: 0; list-style: none; }
  .spools li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 12px; border-block-start: 1px solid var(--line); padding-block: 8px; font-size: 13px; }
  .spool-name { font-weight: 600; overflow-wrap: anywhere; }
  .spool-meta { grid-column: 1; color: var(--muted); font-size: 12px; }
  :global(.watch) { grid-column: 2; grid-row: 1 / span 2; min-block-size: 32px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); padding: 0 10px; color: var(--ink); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; }
  :global(.watch[aria-pressed="true"]) { border-color: var(--primary); background: var(--accent-soft); color: var(--accent-text); }
  :global(.text-button) { border: 0; background: none; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; text-decoration: underline; text-underline-offset: 3px; }
  @media (forced-colors: active) {
    :global(.chip[aria-pressed="true"]), :global(.watch[aria-pressed="true"]) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
</style>
