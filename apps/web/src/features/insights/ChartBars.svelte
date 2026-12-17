<script lang="ts" generics="Id extends string">
  import { tr } from "../../i18n";
  import { untrack } from "svelte";

  import { chooseView, type ChartView } from "./charts";
  import { readChoice, writeChoice } from "./browser-storage";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";

  let {
    views,
    id,
    viewKey,
    tableKey,
    groupLabel,
    tableSummary = tr("app.ins.table"),
  }: {
    views: readonly ChartView<Id>[];
    /** Prefix for element ids, unique on the page. */
    id: string;
    /** Where the chosen grouping is remembered. */
    viewKey: string;
    /** Where the table disclosure's open state is remembered. */
    tableKey: string;
    groupLabel: string;
    tableSummary?: string;
  } = $props();

  // The keys are fixed per chart; the remembered values are read once, when it is drawn.
  let stored = $state(untrack(() => readChoice(viewKey)));
  let tableOpen = $state(untrack(() => readChoice(tableKey) === "1"));
  const view = $derived(chooseView(views, stored));

  function choose(next: Id): void {
    stored = next;
    writeChoice(viewKey, next);
  }
</script>

{#if view}
  <div class="chart">
    {#if views.length > 1}
      <div class="switcher" role="group" aria-label={groupLabel}>
        {#each views as option (option.id)}
          <ToggleRoot pressed={option.id === view.id} onPressedChange={() => choose(option.id)}>
            {option.label}
          </ToggleRoot>
        {/each}
      </div>
    {/if}
    <figure aria-labelledby={`${id}-title`}>
    <figcaption>
      <p class="chart-title" id={`${id}-title`}>{view.title}</p>
      <p class="chart-subtitle">{view.subtitle}</p>
    </figcaption>
    <div class="bars">
      {#each view.bars as bar (bar.label)}
        <div class="bar-row">
          <span class="bar-label" title={bar.label}>{bar.label}</span>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <div class="bar-hit" tabindex="0" role="img" aria-label={bar.description}>
            <div class="bar-track" aria-hidden="true">
              <div class="bar-mark" style:inline-size={`${bar.widthPercent}%`}></div>
              <span class="bar-value">{bar.valueText}</span>
            </div>
            <span class="bar-tooltip" aria-hidden="true">{bar.tooltip}</span>
          </div>
        </div>
      {/each}
    </div>
    </figure>
    <Collapsible.Root class="chart-table" open={tableOpen} onOpenChange={(next) => { tableOpen = next; writeChoice(tableKey, next ? "1" : "0"); }}>
      <Collapsible.Trigger class="chart-table-trigger">{tableSummary}</Collapsible.Trigger>
      <Collapsible.Panel>
      <div class="table-scroll">
        <table>
          <caption class="visually-hidden">{view.table.caption}</caption>
          <thead>
            <tr>
              {#each view.table.headings as heading (heading)}<th scope="col">{heading}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each view.table.rows as row (row[0])}
              <tr>
                <th scope="row">{row[0]}</th>
                {#each row.slice(1) as cell, index (index)}<td>{cell}</td>{/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  </div>
{/if}

<style>
  /* Bars sit on the card; this step keeps 3:1 against it in light mode, and the dark primary does. */
  .chart { --chart-mark: oklch(0.6 0.18 46); min-inline-size: 0; }
  figure { margin: 0; }
  @media (prefers-color-scheme: dark) { .chart { --chart-mark: var(--primary); } }
  .switcher { display: inline-flex; flex-wrap: wrap; gap: 2px; margin-block-end: 12px; border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 2px; }
  .switcher :global(button) { min-block-size: 32px; border: 0; border-radius: 8px; background: transparent; padding: 0 12px; color: var(--muted); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; }
  .switcher :global(button:hover) { color: var(--ink); }
  .switcher :global(button[aria-pressed="true"]) { background: var(--accent-soft); color: var(--accent-text); }
  .switcher :global(button:focus-visible), .bar-hit:focus-visible, :global(.chart-table-trigger:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  figcaption { margin-block-end: 10px; }
  .chart-title { margin: 0; font-size: 14px; font-weight: 700; }
  .chart-subtitle { margin: 2px 0 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
  .bars { display: grid; gap: 2px; }
  .bar-row { display: grid; grid-template-columns: minmax(5.5rem, 9rem) minmax(0, 1fr); align-items: center; gap: 10px; }
  .bar-label { overflow: hidden; color: var(--muted); font-size: 12px; text-align: end; text-overflow: ellipsis; white-space: nowrap; }
  .bar-hit { position: relative; min-inline-size: 0; padding-block: 4px; border-radius: 4px; }
  .bar-track { display: flex; align-items: center; min-inline-size: 0; padding-inline-end: 5.25rem; border-inline-start: 1px solid var(--line-strong); }
  .bar-mark { flex: none; block-size: 16px; border-start-end-radius: 4px; border-end-end-radius: 4px; background: var(--chart-mark); }
  .bar-value { flex: none; margin-inline-start: 8px; color: var(--ink); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .bar-tooltip { position: absolute; inset-inline-start: 0; inset-block-start: 100%; z-index: 2; display: none; margin-block-start: 2px; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--paper); padding: 4px 8px; color: var(--ink); font-size: 12px; white-space: nowrap; box-shadow: 0 4px 14px oklch(0 0 0 / 12%); pointer-events: none; }
  .bar-hit:hover .bar-tooltip, .bar-hit:focus-visible .bar-tooltip { display: block; }
  :global(.chart-table) { margin-block-start: 12px; font-size: 12px; }
  :global(.chart-table-trigger) { display: inline-flex; align-items: center; gap: 6px; min-block-size: 32px; border: 0; background: transparent; padding: 0; cursor: pointer; color: var(--muted); font: inherit; font-weight: 650; }
  :global(.chart-table-trigger)::after { content: "+"; color: var(--accent-text); font-size: 15px; font-weight: 600; }
  :global(.chart-table-trigger[aria-expanded="true"])::after { content: "\2212"; }
  :global(.chart-table-trigger:hover) { color: var(--ink); }
  .table-scroll { overflow-x: auto; margin-block-start: 8px; }
  table { inline-size: 100%; border-collapse: collapse; text-align: start; }
  th, td { padding: 5px 0; padding-inline-end: 12px; text-align: start; }
  th:not(:first-child), td { text-align: end; }
  th:last-child, td:last-child { padding-inline-end: 0; }
  thead th { color: var(--muted); font-weight: 600; }
  tbody tr { border-block-start: 1px solid var(--line); }
  tbody th { font-weight: 600; }
  td { font-variant-numeric: tabular-nums; }
  @media (max-width: 540px) {
    .bar-row { grid-template-columns: minmax(0, 1fr); gap: 2px; padding-block: 4px; }
    .bar-label { text-align: start; font-weight: 600; color: var(--ink); }
    .bar-track { padding-inline-end: 4.75rem; }
  }
  @media (max-width: 440px) {
    .switcher :global(button) { padding: 0 8px; font-size: 11.5px; }
  }
  @media (forced-colors: active) {
    .bar-mark { forced-color-adjust: none; background: Highlight; }
    .bar-tooltip { border-color: CanvasText; }
    .switcher :global(button[aria-pressed="true"]) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
</style>
