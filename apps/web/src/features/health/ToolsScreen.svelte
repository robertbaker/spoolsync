<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool, type LoadResult } from "@spoolsync/core/core/model";
  import {
    checkInventoryHealth,
    HEALTH_ISSUES,
    reorderItems,
    summarizeInventory,
    type CorrectableHealthIssue,
    type HealthCorrection,
  } from "@spoolsync/core/workflow";
  import type {
    HealthBatchSnapshot,
    HistoryDirection,
    StagedHealthFix,
  } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { healthIssueLabel, tr } from "../../i18n";
  import CleanupPanel from "../cleanup/CleanupPanel.svelte";
  import { loadLowStockPolicy } from "../inventory/low-stock-storage";
  import ReferencePanel from "../reference/ReferencePanel.svelte";
  import { loadMatchDecisions } from "../review/match-decision-storage";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import BulkHealthFixes from "./BulkHealthFixes.svelte";
  import ReorderPanel from "./ReorderPanel.svelte";

  let {
    inventories,
    healthBatch,
    draftScope,
    correctionOptions,
    onStage,
    onRemove,
    onRestore,
    onPreview,
  }: {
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
  const summaries = $derived(inventories.map((inventory) => summarizeInventory(inventory)));

  function jumpTo(id: string): void {
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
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
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>
          {tr("app.load.start.trySamples")}
        </ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <section class="tool-summary" aria-label={tr("app.tools.summary")}>
      <article class="stat-card">
        <span>{tr("app.tools.inventories")}</span><strong>{inventories.length}</strong>
      </article>
      <article class="stat-card">
        <span>{tr("app.tools.checked")}</span><strong>{totalSpools}</strong>
      </article>
      <button
        type="button"
        class="stat"
        class:stat-alert={health.affected > 0}
        class:stat-good={health.affected === 0}
        onclick={() => jumpTo("health-title")}
      >
        <span>{tr("app.tools.needCheck")}</span><strong>{health.affected}</strong>
      </button>
      <button
        type="button"
        class="stat"
        class:stat-alert={reorder.length > 0}
        onclick={() => jumpTo("reorder-title")}
      >
        <span>{tr("app.tools.runningLow")}</span><strong>{reorder.length}</strong>
      </button>
    </section>

    {#if correctionOptions.size}
      <BulkHealthFixes
        options={correctionOptions}
        batch={healthBatch}
        {draftScope}
        {onStage}
        {onRemove}
        {onRestore}
        {onPreview}
      />
    {/if}

    <div class="tools-grid">
      <section class="tool-card" aria-labelledby="health-title">
        <div class="tool-heading">
          <h2 class="section-heading" id="health-title">{tr("app.tools.quality")}</h2>
          <span class:good={health.affected === 0} class="health-pill">
            {health.affected === 0
              ? tr("app.tools.good")
              : tr("app.tools.toReview", { count: health.affected })}
          </span>
        </div>
        <p class="tool-description">
          {tr("app.tools.qualityHint")}
        </p>
        {#if issues.length}
          <ul class="metric-list">
            {#each issues as entry (entry.issue)}
              <li>
                <a href={`#/inventory?issue=${entry.issue}`}>
                  {healthIssueLabel(entry.issue)}
                </a><strong>{entry.count}</strong>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="tool-empty-note">{tr("app.tools.noIssues")}</div>
        {/if}
      </section>

      <ReorderPanel items={reorder} />
    </div>

    <CleanupPanel {inventories} />
    <ReferencePanel {inventories} />

    <section class="inventory-breakdown section-block" aria-labelledby="inventory-breakdown-title">
      <div class="section-intro">
        <h2 class="section-heading" id="inventory-breakdown-title">{tr("app.tools.inTab")}</h2>
        <p>{tr("app.tools.inTabHint")}</p>
      </div>
      <ul class="metric-list">
        {#each summaries as summary (summary.source)}
          <li>
            <span>{SOURCE_LABELS[summary.source]}</span><strong>
              {tr("app.tools.breakdown", { count: summary.spools, low: summary.runningLow })}
            </strong>
          </li>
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
  .tools-empty {
    margin-top: 28px;
  }
  .tools-page-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .tool-summary {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin: 26px 0 18px;
  }
  .tool-summary article,
  .tool-summary .stat {
    display: grid;
    gap: 8px;
    border: 1px solid var(--line);
    border-radius: 12px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 15px 17px;
  }
  .tool-summary .stat {
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      scale 140ms ease-out;
  }
  .tool-summary .stat:hover {
    border-color: var(--primary);
    background: var(--accent-soft);
  }
  @media (prefers-reduced-motion: no-preference) {
    .tool-summary .stat:active {
      scale: 0.98;
    }
  }
  .tool-summary .stat:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .tool-summary span {
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  .tool-summary strong {
    font-size: 25px;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }
  .tools-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .tool-card {
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  .tool-card:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .tool-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .tool-description {
    min-height: 42px;
    margin: 10px 0 16px;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.55;
  }
  .health-pill {
    display: inline-flex;
    min-height: 28px;
    align-items: center;
    border: 1px solid color-mix(in oklab, var(--warning) 30%, transparent);
    border-radius: 999px;
    background: var(--orange-soft);
    padding: 0 11px;
    color: var(--orange-dark);
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .health-pill.good {
    border-color: color-mix(in oklab, var(--green) 30%, transparent);
    background: color-mix(in oklab, var(--green) 12%, var(--paper));
    color: var(--green);
  }
  .metric-list {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .metric-list li {
    display: flex;
    min-height: 44px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-top: 1px solid var(--line);
    padding-inline: 6px;
    margin-inline: -6px;
    border-radius: 6px;
    font-size: 13.5px;
    transition: background-color 120ms var(--ease-out);
  }
  .metric-list li:hover {
    background: color-mix(in oklab, var(--secondary) 55%, var(--paper));
  }
  .metric-list a {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .metric-list a:hover {
    text-decoration-thickness: 2px;
  }
  .metric-list strong {
    color: var(--ink);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
  :global(.text-action) {
    border: 0;
    background: transparent;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    padding: 6px 0;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  :global(.text-action:hover) {
    text-decoration-thickness: 2px;
  }
  .tool-empty-note {
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 16px;
    color: var(--muted);
    font-size: 13px;
  }
  .tool-card :global(.button) {
    margin-top: 12px;
  }
  .inventory-breakdown {
    margin-top: 20px;
  }
  .section-intro p {
    margin: 4px 0 10px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.55;
  }
  @media (max-width: 900px) {
    .tool-summary {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .tools-grid {
      grid-template-columns: 1fr;
    }
    .tool-description {
      min-height: 0;
    }
  }
  /* One compact row, so the bar does not cover the staged list on phones. */
  @media (max-width: 500px) {
    .apply-sticky {
      flex-wrap: nowrap;
      gap: 10px;
      padding: 8px 10px;
    }
    .apply-sticky p {
      flex: 1;
      min-width: 0;
      font-size: 12.5px;
      line-height: 1.4;
    }
    .apply-sticky :global(.button) {
      flex: none;
    }
  }
  @media (max-width: 440px) {
    .tool-summary {
      gap: 8px;
    }
    .tool-summary article,
    .tool-summary .stat {
      padding: 12px 14px;
    }
    .tool-summary strong {
      font-size: 22px;
    }
    .tool-card {
      padding: 16px;
    }
  }
  @media print {
    .tools-page-heading .button-row {
      display: none;
    }
  }
</style>
