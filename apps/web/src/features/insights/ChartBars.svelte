<script lang="ts" generics="Id extends string">
  import { untrack } from "svelte";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";
  import { readChoice, writeChoice } from "./browser-storage";
  import { chooseView, type ChartView } from "./charts";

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
        {#each view.bars as bar}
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
    <Collapsible.Root
      class="chart-table"
      open={tableOpen}
      onOpenChange={(next) => {
        tableOpen = next;
        writeChoice(tableKey, next ? "1" : "0");
      }}
    >
      <Collapsible.Trigger class="chart-table-trigger">{tableSummary}</Collapsible.Trigger>
      <Collapsible.Panel>
        <div class="table-scroll">
          <table>
            <caption class="visually-hidden">
              {view.table.caption}
            </caption>
            <thead>
              <tr>
                {#each view.table.headings as heading (heading)}
                  <th scope="col">{heading}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each view.table.rows as row}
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
  .chart {
    --chart-mark: var(--primary);
    min-inline-size: 0;
  }
  figure {
    margin: 0;
  }
  .switcher {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-block-end: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-sunken);
    padding: 3px;
  }
  .switcher :global(button) {
    min-block-size: 30px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    padding: 0 12px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    transition:
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .switcher :global(button:hover) {
    color: var(--ink);
  }
  .switcher :global(button[aria-pressed="true"]) {
    background: var(--paper);
    color: var(--accent-text);
    box-shadow: var(--shadow-xs);
  }
  .switcher :global(button:focus-visible),
  .bar-hit:focus-visible,
  :global(.chart-table-trigger:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  figcaption {
    margin-block-end: 12px;
  }
  .chart-title {
    margin: 0;
    color: var(--ink);
    font-size: 14.5px;
    font-weight: 710;
    letter-spacing: -0.015em;
  }
  .chart-subtitle {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.5;
  }
  .bars {
    display: grid;
    gap: 3px;
  }
  .bar-row {
    display: grid;
    grid-template-columns: minmax(5.5rem, 9.5rem) minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }
  .bar-label {
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    font-weight: 550;
    text-align: end;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar-hit {
    position: relative;
    min-inline-size: 0;
    padding-block: 4px;
    border-radius: 6px;
    transition: background-color 120ms var(--ease-out);
  }
  .bar-hit:hover {
    background: color-mix(in oklab, var(--secondary) 45%, transparent);
  }
  .bar-track {
    display: flex;
    align-items: center;
    min-inline-size: 0;
    padding-inline-end: 5.25rem;
    border-inline-start: 1px solid var(--line-strong);
  }
  .bar-mark {
    flex: none;
    block-size: 16px;
    border-start-end-radius: 5px;
    border-end-end-radius: 5px;
    background: var(--chart-mark);
    transition:
      inline-size 220ms var(--ease-out),
      filter 120ms var(--ease-out);
  }
  .bar-hit:hover .bar-mark {
    filter: brightness(1.06);
  }
  .bar-value {
    flex: none;
    margin-inline-start: 8px;
    color: var(--ink);
    font-size: 12px;
    font-weight: 640;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .bar-tooltip {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: 100%;
    z-index: 2;
    display: none;
    margin-block-start: 4px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding: 5px 9px;
    color: var(--ink);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    box-shadow: var(--shadow-md);
    pointer-events: none;
  }
  .bar-hit:hover .bar-tooltip,
  .bar-hit:focus-visible .bar-tooltip {
    display: block;
  }
  :global(.chart-table) {
    margin-block-start: 12px;
    font-size: 12px;
  }
  :global(.chart-table-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-block-size: 32px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    padding: 0 4px;
    cursor: pointer;
    color: var(--muted);
    font: inherit;
    font-weight: 650;
  }
  :global(.chart-table-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 15px;
    font-weight: 600;
  }
  :global(.chart-table-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.chart-table-trigger:hover) {
    color: var(--ink);
  }
  .table-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    margin-block-start: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    text-align: start;
  }
  th,
  td {
    padding: 7px 12px;
    text-align: start;
  }
  th:not(:first-child),
  td {
    text-align: end;
  }
  thead th {
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  tbody tr {
    border-block-start: 1px solid var(--line);
  }
  tbody th {
    color: var(--ink);
    font-weight: 600;
  }
  td {
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 540px) {
    .bar-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 2px;
      padding-block: 4px;
    }
    .bar-label {
      text-align: start;
      font-weight: 620;
      color: var(--ink);
    }
    .bar-track {
      padding-inline-end: 4.75rem;
    }
  }
  @media (max-width: 440px) {
    .switcher :global(button) {
      padding: 0 8px;
      font-size: 11.5px;
    }
  }
  @media (forced-colors: active) {
    .bar-mark {
      forced-color-adjust: none;
      background: Highlight;
    }
    .bar-tooltip {
      border-color: CanvasText;
    }
    .switcher :global(button[aria-pressed="true"]) {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
