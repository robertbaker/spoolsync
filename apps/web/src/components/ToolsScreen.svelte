<script lang="ts">
  import { healthIssueLabel, tr } from "../lib/i18n";
  import {
    SOURCE_LABELS,
    type CommonSpool,
    type LoadResult,
  } from "@spoolsync/core/core/model";
  import {
    checkInventoryHealth,
    formatReorderList,
    HEALTH_ISSUES,
    reorderItems,
    spoolKey,
    summarizeInventory,
    type CorrectableHealthIssue,
    type HealthCorrection,
  } from "@spoolsync/core/workflow";

  import { loadMatchDecisions } from "~/lib/browser/storage";
  import { loadLowStockPolicy } from "~/lib/low-stock";
  import { tryLoadSampleInventories } from "../lib/sample-loader";
  import type { HealthBatchSnapshot, HistoryDirection, StagedHealthFix } from "@spoolsync/core/workflow";
  import BulkHealthFixes from "./BulkHealthFixes.svelte";
  import CleanupPanel from "./CleanupPanel.svelte";
  import ReferencePanel from "./ReferencePanel.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { inventories, healthBatch, draftScope, correctionOptions, onStage, onRemove, onRestore, onPreview }: {
    inventories: readonly LoadResult[];
    healthBatch: HealthBatchSnapshot;
    draftScope: string;
    correctionOptions: ReadonlyMap<CorrectableHealthIssue, CommonSpool[]>;
    onStage: (correction: HealthCorrection, editingId: number | null) => boolean;
    onRemove: (id: number) => void;
    onRestore: (direction: HistoryDirection) => readonly StagedHealthFix[];
    onPreview: () => void;
  } = $props();
  let status = $state("");
  let showAllLow = $state(false);
  let sampleStatus = $state("");

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }

  const totalSpools = $derived(
    inventories.reduce((total, inventory) => total + inventory.spools.length, 0),
  );
  const health = $derived(checkInventoryHealth(inventories));
  const issues = $derived(
    HEALTH_ISSUES.flatMap((issue) =>
      health.counts[issue] ? [{ issue, count: health.counts[issue] }] : [],
    ),
  );
  const reorder = $derived(reorderItems(inventories, loadMatchDecisions(), loadLowStockPolicy()));
  const reorderText = $derived(formatReorderList(reorder));
  const summaries = $derived(inventories.map((inventory) => summarizeInventory(inventory)));

  function downloadReorderList(): void {
    const blob = new Blob([reorderText], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `spoolsync-reorder-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(href);
    status = tr("app.tools.reorderDownloaded", { count: reorder.length });
  }
</script>

<section aria-labelledby="tools-title">
  <header class="tools-page-heading">
    <div>
      <h1 class="page-heading" id="tools-title">{tr("app.page.inventoryHealth")}</h1>
      <p class="page-description">
        {tr("app.tools.desc")}
      </p>
    </div>
    {#if totalSpools > 0}
      <div class="button-row">
        <a class="button secondary" href="#/inventory">{tr("app.load.back")}</a>
      </div>
    {/if}
  </header>

  {#if totalSpools === 0}
    <section class="empty-state tools-empty">
      <h2 class="section-heading">{tr("app.rev.emptyTitle")}</h2>
      <p>{tr("app.tools.emptyText")}</p>
      <div class="button-row">
        <a class="button" href="#/load">{tr("app.page.loadInventories")}</a>
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>{tr("app.load.start.trySamples")}</ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <section class="tool-summary" aria-label={tr("app.tools.summary")}>
      <article><span>{tr("app.tools.inventories")}</span><strong>{inventories.length}</strong></article>
      <article><span>{tr("app.tools.checked")}</span><strong>{totalSpools}</strong></article>
      <article><span>{tr("app.tools.needCheck")}</span><strong>{health.affected}</strong></article>
      <article><span>{tr("app.tools.runningLow")}</span><strong>{reorder.length}</strong></article>
    </section>

    {#if correctionOptions.size}
      <BulkHealthFixes options={correctionOptions} batch={healthBatch} {draftScope} {onStage} {onRemove} {onRestore} {onPreview} />
    {/if}

    <div class="tools-grid">
      <section class="tool-card" aria-labelledby="health-title">
        <div class="tool-heading">
          <h2 class="section-heading" id="health-title">{tr("app.tools.quality")}</h2>
          <span class:good={health.affected === 0} class="health-pill">
            {health.affected === 0 ? tr("app.tools.good") : tr("app.tools.toReview", { count: health.affected })}
          </span>
        </div>
        <p class="tool-description">
          {tr("app.tools.qualityHint")}
        </p>
        {#if issues.length}
          <ul class="metric-list">
            {#each issues as entry (entry.issue)}
              <li><a href={`#/inventory?issue=${entry.issue}`}>{healthIssueLabel(entry.issue)}</a><strong>{entry.count}</strong></li>
            {/each}
          </ul>
        {:else}
          <div class="tool-empty-note">{tr("app.tools.noIssues")}</div>
        {/if}
      </section>

      <section class="tool-card" aria-labelledby="reorder-title">
        <div class="tool-heading">
          <h2 class="section-heading" id="reorder-title">{tr("app.tools.runningLow")}</h2>
          <span class="count-pill" class:urgent={reorder.length > 0}>{reorder.length}</span>
        </div>
        <p class="tool-description">
          {tr("app.tools.lowHint")}
        </p>
        {#if reorder.length}
          <ul class="low-list">
            {#each (showAllLow ? reorder : reorder.slice(0, 6)) as item (`${item.spool.source}:${item.spool.sourceId}`)}
              <li>
                <span><a href={`#/review?spool=${encodeURIComponent(spoolKey(item.spool))}`}>{[item.spool.vendor, item.spool.material, item.spool.name].filter(Boolean).join(" ") || tr("app.tools.unlabelled")}</a><small>{SOURCE_LABELS[item.spool.source]}</small></span>
                <strong>{item.spool.remainingWeight === null ? tr("app.tools.weightUnknown") : tr("app.tools.gramsLeft", { grams: Math.round(item.spool.remainingWeight) })}</strong>
              </li>
            {/each}
          </ul>
          {#if reorder.length > 6}
            <div class="low-more-row">
              <p class="more-note">{tr("app.tools.showingLow", { shown: showAllLow ? reorder.length : 6, total: reorder.length })}</p>
              <ButtonRoot class="text-action" onclick={() => { showAllLow = !showAllLow; }}>
                {showAllLow ? tr("app.tools.showFewer") : tr("app.pager.all", { total: reorder.length })}
              </ButtonRoot>
            </div>
          {/if}
          <ButtonRoot class="button secondary" onclick={downloadReorderList}>{tr("app.tools.downloadReorder")}</ButtonRoot>
        {:else}
          <div class="tool-empty-note">{tr("app.tools.noLow")}</div>
        {/if}
      </section>
    </div>

    <CleanupPanel {inventories} />
    <ReferencePanel {inventories} />

    <section class="inventory-breakdown section-block" aria-labelledby="inventory-breakdown-title">
      <div class="section-intro"><h2 class="section-heading" id="inventory-breakdown-title">{tr("app.tools.inTab")}</h2><p>{tr("app.tools.inTabHint")}</p></div>
      <ul class="metric-list">
        {#each summaries as summary (summary.source)}
          <li><span>{SOURCE_LABELS[summary.source]}</span><strong>{tr("app.tools.breakdown", { count: summary.spools, low: summary.runningLow })}</strong></li>
        {/each}
      </ul>
    </section>

    {#if healthBatch.fixes.length > 0}
      <div class="apply-sticky" data-print="hide">
        <p>{tr("app.inv.stagedHint")}</p>
        <ButtonRoot class="button" onclick={onPreview}>{tr("app.inv.previewFixes")}</ButtonRoot>
      </div>
    {/if}
  {/if}

  <p class="status" role="status" aria-live="polite">{status}</p>
</section>

<style>
  .tools-empty { margin-top: 28px; }
  .tools-page-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; }
  .tool-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 26px 0 18px; }
  .tool-summary article { display: grid; gap: 8px; border: 1px solid var(--line); border-radius: 12px; corner-shape: squircle; background: var(--paper); padding: 15px 17px; }
  .tool-summary span { color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: .08em; }
  .tool-summary strong { font-size: 25px; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
  .tools-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .tool-card { min-width: 0; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); padding: 20px; }
  .tool-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .tool-description { min-height: 42px; margin: 10px 0 16px; color: var(--muted); font-size: 13px; line-height: 1.55; }
  .health-pill, .count-pill { display: inline-flex; min-height: 28px; align-items: center; border-radius: 999px; background: var(--secondary); padding: 0 10px; color: var(--muted); font-size: 12px; font-weight: 700; white-space: nowrap; }
  .health-pill { background: var(--orange-soft); color: var(--orange-dark); }
  .health-pill.good { background: color-mix(in oklab, var(--green) 14%, var(--paper)); color: var(--green); }
  .count-pill.urgent { background: var(--orange-soft); color: var(--orange-dark); }
  .metric-list, .low-list { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
  .metric-list li, .low-list li { display: flex; min-height: 43px; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--line); font-size: 13px; }
  .metric-list a, .low-list a { color:var(--accent-text); text-decoration:underline; text-underline-offset:3px; }
  .metric-list strong, .low-list > li > strong { color: var(--ink); font-size: 12px; font-variant-numeric: tabular-nums; text-align: end; }
  .low-more-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 8px; }
  .more-note { margin: 0; color: var(--muted); font-size: 12px; }
  :global(.text-action) { border: 0; background: transparent; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; text-decoration: underline; text-underline-offset: 3px; }
  .tool-empty-note { border-radius: 9px; background: var(--secondary); padding: 16px; color: var(--muted); font-size: 13px; }
  .low-list li { min-height: 54px; }
  .low-list li > span { display: grid; gap: 3px; min-width: 0; }
  .low-list li > span a { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
  .low-list small { color: var(--muted); font-size: 11px; }
  .tool-card :global(.button) { margin-top: 12px; }
  .inventory-breakdown { margin-top: 20px; }
  @media (max-width: 900px) { .tool-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tools-grid { grid-template-columns: 1fr; } .tool-description { min-height: 0; } }
  @media (max-width: 440px) { .tool-card { padding: 16px; } .low-list li { align-items: flex-start; flex-direction: column; gap: 5px; padding-block: 10px; } .low-list > li > strong { text-align: start; } }
  @media (max-width: 380px) { .tool-summary { grid-template-columns: 1fr; } }
  @media print { .tools-page-heading .button-row { display: none; } }
</style>
