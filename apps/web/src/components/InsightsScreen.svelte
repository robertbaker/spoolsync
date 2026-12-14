<script lang="ts">
  import { tr } from "../lib/i18n";
  import { tryLoadSampleInventories } from "../lib/sample-loader";
  import { ButtonRoot } from "./starwind-primitives/button";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { combinedTrend, type StockPoint } from "@spoolsync/core/workflow";

  import ChartBars from "./ChartBars.svelte";
  import ChartTrend from "./ChartTrend.svelte";
  import InsightsChanges from "./InsightsChanges.svelte";
  import InsightsDuplicates from "./InsightsDuplicates.svelte";
  import InsightsFilters from "./InsightsFilters.svelte";
  import InsightsHealth from "./InsightsHealth.svelte";
  import { readHealthHistory, recordHealthPoint, type HealthPoint } from "~/lib/browser/storage/health-history";
  import { INVENTORIES_CHANGED_EVENT } from "~/scripts/load/state";
  import InsightsReport from "./InsightsReport.svelte";
  import InsightsStats from "./InsightsStats.svelte";
  import InsightsWatchlist from "./InsightsWatchlist.svelte";
  import {
    browserChartFormat,
    browserHistoryStorage,
    browserPanelStorage,
    loadCleanupSettings,
    loadMatchDecisions,
    readStockHistory,
    toggleWatched,
  } from "../lib/insights-browser";
  import { costViews, remainingViews } from "../lib/insights-charts";
  import { reconcileHistory, type InsightsHistory } from "../lib/insights-history";
  import {
    buildInsights,
    cleanupSpoolCount,
    filterChips,
    healthScore,
    spoolsFor,
    watchlistRows,
    type InsightFilter,
  } from "../lib/insights-panels";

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
      cleanupSpoolCount(inventories, loadCleanupSettings().enabled, new Date().toISOString().slice(0, 10)),
    ),
  );
  const chips = $derived(filterChips(insights));
  // A filter whose spools are gone (unwatched, unloaded) would list nothing, so it is dropped.
  const activeFilter = $derived(
    requestedFilter && chips.some((chip) => chip.id === requestedFilter && !chip.href) ? requestedFilter : null,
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
    const signature = [score.score, score.spools, ...inventories.map((inventory) => `${inventory.source}@${inventory.loadedAt}`)].join("|");
    if (signature === recordedHealth) return;
    recordedHealth = signature;
    healthPoints = recordHealthPoint({ at: new Date().toISOString(), score: score.score, spools: score.spools });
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
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>{tr("app.load.start.trySamples")}</ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <InsightsStats {inventories} {format} />

    <div class="grid two">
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

    <div class="grid two">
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

    <div class="grid two">
      <section class="card" aria-labelledby="insights-changes-title">
        <InsightsChanges {history} {format} />
      </section>
      <section class="card" aria-labelledby="insights-watchlist-title">
        <InsightsWatchlist rows={watchlist.rows} absent={watchlist.absent} {format} onUnwatch={toggleWatch} />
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
  .insights { display: grid; gap: 16px; }
  .insights > header { margin-block-end: 8px; }
  .grid { display: grid; gap: 16px; }
  .grid.two { grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr)); }
  .card { min-inline-size: 0; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); padding: 20px; scroll-margin-block-start: 80px; }
  .card-title { margin: 0; font-size: 14px; font-weight: 700; }
  .card-note { margin: 4px 0 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
  @media (max-width: 440px) { .card { padding: 16px; } }
  @media print { .card { break-inside: avoid; } #insights-filters { display: none; } }
</style>
