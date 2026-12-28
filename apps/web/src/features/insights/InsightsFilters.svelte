<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import { spoolKey } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr, trNumber } from "../../i18n";
  import type { ChartFormat } from "./charts";
  import { spoolLabel, type FilterChip, type InsightFilter } from "./panels";

  let {
    chips,
    active,
    spools,
    watched,
    format,
    onFilter,
    onToggleWatch,
  }: {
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
          <a class="chip" href={chip.href}>
            {chip.label} <span class="count">{trNumber(chip.count)}</span>
          </a>
        {:else}
          <ToggleRoot
            class="chip"
            pressed={active === chip.id}
            onPressedChange={() => choose(chip.id)}
          >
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
      <h3 id="insights-matches-title">
        {tr("app.ins.matchesTitle", { label: activeChip.label, count: spools.length })}
      </h3>
      <ButtonRoot class="text-button" onclick={() => onFilter(null)}>
        {tr("app.ins.filters.clear")}
      </ButtonRoot>
    </div>
    <ul class="spools">
      {#each shown as spool (spoolKey(spool))}
        {@const key = spoolKey(spool)}
        <li>
          <span class="spool-name">{spoolLabel(spool)}</span>
          <span class="spool-meta">
            {[
              SOURCE_LABELS[spool.source],
              tr("app.ins.id", { id: spool.sourceId }),
              spool.remainingWeight === null
                ? null
                : tr("app.ins.left", { weight: format.weight(spool.remainingWeight) }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <ToggleRoot
            class="watch"
            pressed={watched.has(key)}
            aria-label={tr("app.ins.watchLabel", { spool: spoolLabel(spool) })}
            onPressedChange={() => onToggleWatch(key)}
          >
            {watched.has(key) ? tr("app.ins.watching") : tr("app.ins.watch")}
          </ToggleRoot>
        </li>
      {/each}
    </ul>
    {#if spools.length > limit}
      <ButtonRoot class="text-button" onclick={() => (limit += PAGE)}>
        {tr("app.ins.moreOf", {
          count: Math.min(PAGE, spools.length - limit),
          remaining: spools.length - limit,
        })}
      </ButtonRoot>
    {/if}
  </section>
{/if}

<style>
  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    flex-wrap: balance;
    gap: 8px;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
  }
  :global(.chip) {
    display: inline-flex;
    min-block-size: 34px;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    padding: 4px 12px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  :global(.chip:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--surface-subtle);
    box-shadow: var(--shadow-sm);
  }
  :global(.chip[aria-pressed="true"]) {
    border-color: color-mix(in oklab, var(--primary) 70%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
    box-shadow: none;
  }
  :global(.chip:focus-visible),
  :global(.watch:focus-visible),
  :global(.text-button:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .count {
    border-radius: 999px;
    background: var(--secondary);
    padding: 1px 7px;
    font-size: 11.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  :global(.chip[aria-pressed="true"]) .count {
    background: color-mix(in oklab, var(--primary) 20%, var(--paper));
    color: var(--accent-text);
  }
  .matches {
    margin-block-start: 16px;
    border-block-start: 1px solid var(--line);
    padding-block-start: 14px;
  }
  .matches-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  h3 {
    margin: 0;
    color: var(--ink);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }
  .spools {
    display: grid;
    margin: 10px 0 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    overflow: clip;
    background: var(--paper);
    list-style: none;
  }
  .spools li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 2px 12px;
    border-block-start: 1px solid var(--line);
    padding: 9px 14px;
    font-size: 13px;
    transition: background-color 120ms var(--ease-out);
  }
  .spools li:first-child {
    border-block-start: 0;
  }
  .spools li:hover {
    background: color-mix(in oklab, var(--secondary) 45%, transparent);
  }
  .spool-name {
    color: var(--ink);
    font-weight: 620;
    overflow-wrap: anywhere;
  }
  .spool-meta {
    grid-column: 1;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  :global(.watch) {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-block-size: 32px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding: 0 11px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  :global(.watch:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--surface-subtle);
  }
  :global(.watch[aria-pressed="true"]) {
    border-color: color-mix(in oklab, var(--primary) 70%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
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
    padding: 6px 4px;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  :global(.text-button:hover) {
    text-decoration-thickness: 2px;
  }
  @media (forced-colors: active) {
    :global(.chip[aria-pressed="true"]),
    :global(.watch[aria-pressed="true"]) {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
