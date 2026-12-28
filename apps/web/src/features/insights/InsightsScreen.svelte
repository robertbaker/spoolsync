<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { combinedTrend, type StockPoint } from "@spoolsync/core/workflow";
  import { localDay } from "@spoolsync/web-shared/i18n";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { INVENTORIES_CHANGED_EVENT } from "../sources/load-state";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import {
    browserChartFormat,
    browserHistoryStorage,
    browserPanelStorage,
    loadCleanupSettings,
    loadMatchDecisions,
    readStockHistory,
    toggleWatched,
  } from "./browser-storage";
  import ChartBars from "./ChartBars.svelte";
  import { costViews, remainingViews } from "./charts";
  import ChartTrend from "./ChartTrend.svelte";
  import { readHealthHistory, recordHealthPoint, type HealthPoint } from "./health-history-storage";
  import { reconcileHistory, type InsightsHistory } from "./history";
  import InsightsChanges from "./InsightsChanges.svelte";
  import InsightsDuplicates from "./InsightsDuplicates.svelte";
  import InsightsFilters from "./InsightsFilters.svelte";
  import InsightsHealth from "./InsightsHealth.svelte";
  import InsightsReport from "./InsightsReport.svelte";
  import InsightsStats from "./InsightsStats.svelte";
  import InsightsWatchlist from "./InsightsWatchlist.svelte";
  import {
    buildInsights,
    cleanupSpoolCount,
    filterChips,
    healthScore,
    spoolsFor,
    watchlistRows,
    type InsightFilter,
  } from "./panels";

  let sampleStatus = $state("");

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }

  let { inventories }: { inventories: readonly LoadResult[] } = $props();

  const format = browserChartFormat();
  let watchRevision = $state(0);
  let decisionRevision = $state(0);
  let requestedFilter = $state<InsightFilter | null>(null);
  let history = $state.raw<InsightsHistory>({ visits: [], files: [] });
  let trend = $state.raw<StockPoint[]>([]);
  let healthPoints = $state.raw<HealthPoint[]>(readHealthHistory());
  let recordedHealth = "";

  $effect(() => {
    const onChanged = () => {
      decisionRevision++;
    };
    document.addEventListener(INVENTORIES_CHANGED_EVENT, onChanged);
    return () => {
      document.removeEventListener(INVENTORIES_CHANGED_EVENT, onChanged);
    };
  });

  const insights = $derived.by(() => {
    void watchRevision;
    void decisionRevision;
    return buildInsights(inventories, browserPanelStorage);
  });
  const decisions = $derived.by(() => {
    void inventories;
    void decisionRevision;
    return loadMatchDecisions();
  });
  const remaining = $derived(remainingViews(inventories, decisions, format));
  const costs = $derived(costViews(inventories, decisions, format));
  const score = $derived(
    healthScore(
      insights,
      cleanupSpoolCount(inventories, loadCleanupSettings().enabled, localDay()),
    ),
  );
  const chips = $derived(filterChips(insights));
  // A filter whose spools are gone (unwatched, unloaded) would list nothing, so it is dropped.
  const activeFilter = $derived(
    requestedFilter && chips.some((chip) => chip.id === requestedFilter && !chip.href)
      ? requestedFilter
      : null,
  );
  const filtered = $derived(activeFilter ? spoolsFor(insights, inventories, activeFilter) : []);
  const watchlist = $derived(watchlistRows(insights, inventories, history.visits));

  // Bring the remembered history (stock totals and file comparisons) up to date with what is loaded.
  $effect(() => {
    if (!inventories.length) return;
    history = reconcileHistory(inventories, browserHistoryStorage);
    trend = combinedTrend(readStockHistory());
  });

  // One health point per distinct set of loaded inventories and result, so redraws add no history.
  $effect(() => {
    if (score.score === null) return;
    const signature = [
      score.score,
      score.spools,
      ...inventories.map((inventory) => `${inventory.source}@${inventory.loadedAt}`),
    ].join("|");
    if (signature === recordedHealth) return;
    recordedHealth = signature;
    healthPoints = recordHealthPoint({
      at: new Date().toISOString(),
      score: score.score,
      spools: score.spools,
    });
  });

  function toggleWatch(key: string): void {
    toggleWatched(key);
    watchRevision++;
  }

  function showFilter(filter: InsightFilter | null): void {
    requestedFilter = filter;
    if (filter)
      queueMicrotask(() =>
        document.getElementById("insights-filters")?.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        }),
      );
  }

  const sections = $derived([
    { id: "insights-health-title", label: tr("health.title") },
    { id: "insights-filters-title", label: tr("app.ins.filters.title") },
    { id: "insights-changes-title", label: tr("app.ins.changes.title") },
    { id: "insights-watchlist-title", label: tr("app.ins.watch.title") },
    { id: "insights-duplicates-title", label: tr("app.ins.chip.duplicates") },
    { id: "insights-report-title", label: tr("app.ins.report.title") },
  ]);

  function jumpTo(id: string): void {
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
</script>

<section class="insights" aria-labelledby="insights-title">
  <header>
    <h1 class="page-heading" id="insights-title">{tr("app.nav.insights")}</h1>
    <p class="page-description">
      {tr("app.ins.intro")}
    </p>
  </header>

  {#if inventories.length === 0}
    <section class="empty-state">
      <h2 class="section-heading">{tr("app.ins.emptyTitle")}</h2>
      <p>{tr("app.ins.emptyHint")}</p>
      <div class="button-row">
        <a class="button" href="#/load">{tr("app.page.loadInventories")}</a>
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>
          {tr("app.load.start.trySamples")}
        </ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <InsightsStats {inventories} {format} />

    <nav class="jump" aria-label={tr("app.ins.jump")}>
      {#each sections as section (section.id)}
        <button type="button" onclick={() => jumpTo(section.id)}>{section.label}</button>
      {/each}
    </nav>

    <div class="two grid">
      {#if remaining.length}
        <section class="card" aria-label={tr("app.ins.remainingChart")}>
          <ChartBars
            id="insights-remaining"
            views={remaining}
            viewKey="spoolsync:chart-view"
            tableKey="spoolsync:chart-table-open"
            groupLabel={tr("app.ins.groupChart")}
          />
        </section>
      {/if}
      <section class="card" aria-label={tr("app.ins.costChart")}>
        {#if costs.length}
          <ChartBars
            id="insights-cost"
            views={costs}
            viewKey="spoolsync:cost-view"
            tableKey="spoolsync:cost-table-open"
            groupLabel={tr("app.ins.groupCost")}
            tableSummary={tr("app.ins.costTable")}
          />
        {:else}
          <p class="card-title">{tr("app.ins.costTitle")}</p>
          <p class="card-note">
            {tr("app.ins.costEmpty")}
          </p>
        {/if}
      </section>
    </div>

    <section class="card" aria-label={tr("app.ins.trendCard")}>
      <ChartTrend points={trend} {format} />
    </section>

    <div class="two grid">
      <section class="card" aria-labelledby="insights-health-title">
        <InsightsHealth {score} history={healthPoints} onFilter={showFilter} />
      </section>
      <section class="card" id="insights-filters" aria-labelledby="insights-filters-title">
        <InsightsFilters
          {chips}
          active={activeFilter}
          spools={filtered}
          watched={insights.watched}
          {format}
          onFilter={showFilter}
          onToggleWatch={toggleWatch}
        />
      </section>
    </div>

    <div class="two grid">
      <section class="card" aria-labelledby="insights-changes-title">
        <InsightsChanges {history} {format} />
      </section>
      <section class="card" aria-labelledby="insights-watchlist-title">
        <InsightsWatchlist
          rows={watchlist.rows}
          absent={watchlist.absent}
          {format}
          onUnwatch={toggleWatch}
        />
      </section>
    </div>

    <section class="card" aria-labelledby="insights-duplicates-title">
      <InsightsDuplicates
        groups={insights.duplicates}
        spoolCount={insights.duplicateSpoolKeys.size}
        {format}
        onShow={() => showFilter("duplicates")}
      />
    </section>

    <section class="card" aria-labelledby="insights-report-title">
      <InsightsReport {inventories} />
    </section>
  {/if}
</section>

<style>
  .insights {
    display: grid;
    gap: 16px;
  }
  .insights > header {
    margin-block-end: 8px;
  }
  .insights :global(.section-heading) {
    scroll-margin-block-start: 90px;
  }
  .jump {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .jump button {
    min-block-size: 34px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    font-weight: 620;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .jump button:hover {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }
  .jump button:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  /* Phones scroll the jump links sideways so they take one row, not three. */
  @media (max-width: 40rem) {
    .jump {
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: thin;
      padding-block: 3px;
    }
    .jump button {
      flex: none;
    }
  }
  @media print {
    .jump {
      display: none;
    }
  }
  .grid {
    display: grid;
    gap: 16px;
  }
  .grid.two {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
  }
  .card {
    min-inline-size: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    box-shadow: var(--shadow-xs);
    scroll-margin-block-start: 80px;
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  .card:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .card-title {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
  }
  .card-note {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  @media (max-width: 440px) {
    .card {
      padding: 16px;
    }
  }
  @media print {
    .card {
      break-inside: avoid;
    }
    #insights-filters {
      display: none;
    }
  }
</style>
