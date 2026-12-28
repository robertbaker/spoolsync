<script lang="ts">
  import type { StockPoint } from "@spoolsync/core/workflow";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr, trDate, trNumber } from "../../i18n";
  import { readChoice, writeChoice } from "./browser-storage";
  import { describeTrend, trendGeometry, type ChartFormat } from "./charts";

  let { points, format }: { points: readonly StockPoint[]; format: ChartFormat } = $props();

  const TABLE_KEY = "spoolsync:trend-table-open";
  let tableOpen = $state(readChoice(TABLE_KEY) === "1");
  const summary = $derived(describeTrend(points, format));
  const geometry = $derived(points.length >= 2 ? trendGeometry(points) : null);
  const dayTime = (at: string) => trDate(at, { dateStyle: "medium", timeStyle: "short" });
</script>

<figure class="trend" aria-labelledby="insights-trend-title">
  <figcaption>
    <p class="chart-title" id="insights-trend-title">{tr("app.chart.trend.title")}</p>
    {#if geometry}
      <p class="chart-subtitle">
        {tr("app.chart.trend.many", { summary })}
      </p>
    {:else if points.length}
      <p class="chart-subtitle">
        {tr("app.chart.trend.one", { summary })}
      </p>
    {:else}
      <p class="chart-subtitle">
        {tr("app.chart.trend.none")}
      </p>
    {/if}
  </figcaption>
  {#if geometry}
    <svg
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      role="img"
      aria-label={tr("app.chart.trend.aria", {
        summary,
        count: points.length,
        first: geometry.firstLabel,
        last: geometry.lastLabel,
      })}
    >
      {#each geometry.ticks as tick (tick.grams)}
        <line
          class="grid"
          x1={geometry.plot.left}
          x2={geometry.plot.right}
          y1={tick.y}
          y2={tick.y}
        />
        <text class="axis" x={geometry.plot.left - 6} y={tick.y + 3} text-anchor="end">
          {format.weightValue(tick.grams)}
        </text>
      {/each}
      <text class="axis" x={geometry.plot.left} y={geometry.height - 8} text-anchor="start">
        {geometry.firstLabel}
      </text>
      <text class="axis" x={geometry.plot.right} y={geometry.height - 8} text-anchor="end">
        {geometry.lastLabel}
      </text>
      <path class="line" d={geometry.path} />
      {#each geometry.points as dot (dot.point.at)}
        <circle class="point" cx={dot.x} cy={dot.y} r="3.5" aria-hidden="true">
          <title>{dayTime(dot.point.at)}: {format.weight(dot.point.totalGrams)}</title>
        </circle>
      {/each}
    </svg>
    <Collapsible.Root
      class="chart-table"
      open={tableOpen}
      onOpenChange={(next) => {
        tableOpen = next;
        writeChoice(TABLE_KEY, next ? "1" : "0");
      }}
    >
      <Collapsible.Trigger class="chart-table-trigger">
        {tr("app.chart.trend.table")}
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <div class="table-scroll">
          <table>
            <caption class="visually-hidden">
              {tr("app.chart.trend.caption")}
            </caption>
            <thead>
              <tr>
                <th scope="col">{tr("app.chart.trend.loaded")}</th>
                <th scope="col">{tr("app.chart.col.spools")}</th>
                <th scope="col">{tr("app.chart.col.remaining", { unit: format.unit })}</th>
              </tr>
            </thead>
            <tbody>
              {#each points.toReversed() as point (point.at)}
                <tr>
                  <th scope="row">{dayTime(point.at)}</th>
                  <td>{trNumber(point.spoolCount)}</td>
                  <td>{format.weightValue(point.totalGrams)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  {/if}
</figure>

<style>
  .trend {
    --chart-mark: var(--primary);
    margin: 0;
    min-inline-size: 0;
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
    font-variant-numeric: tabular-nums;
  }
  svg {
    display: block;
    inline-size: 100%;
    max-inline-size: 48rem;
    block-size: auto;
    overflow: visible;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 8px;
  }
  .grid {
    stroke: var(--line-strong);
    stroke-opacity: 0.45;
    stroke-width: 1;
    stroke-dasharray: 3 3;
  }
  .axis {
    fill: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .line {
    fill: none;
    stroke: var(--chart-mark);
    stroke-width: 2.5;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .point {
    fill: var(--chart-mark);
    stroke: var(--paper);
    stroke-width: 1.5;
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
  :global(.chart-table-trigger:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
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
  @media (forced-colors: active) {
    .line {
      forced-color-adjust: none;
      stroke: Highlight;
    }
    .point {
      forced-color-adjust: none;
      fill: Highlight;
    }
    .axis {
      fill: CanvasText;
    }
    .grid {
      stroke: GrayText;
    }
  }
</style>
