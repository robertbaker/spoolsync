<script lang="ts">
  import {
    SOURCE_IDS,
    SOURCE_LABELS,
    type LoadResult,
  } from "@spoolsync/core/core/model";
  import {
    checkInventoryHealth,
    formatReorderList,
    HEALTH_ISSUES,
    HEALTH_LABELS,
    reorderItems,
    summarizeInventory,
  } from "@spoolsync/core/workflow";
  import { onMount } from "svelte";

  import { loadMatchDecisions, readLoadResult } from "~/lib/browser/storage";

  let inventories = $state<LoadResult[]>([]);
  let status = $state("");

  const totalSpools = $derived(
    inventories.reduce((total, inventory) => total + inventory.spools.length, 0),
  );
  const health = $derived(checkInventoryHealth(inventories));
  const issues = $derived(
    HEALTH_ISSUES.flatMap((issue) =>
      health.counts[issue] ? [{ issue, count: health.counts[issue] }] : [],
    ),
  );
  const reorder = $derived(reorderItems(inventories, loadMatchDecisions()));
  const reorderText = $derived(formatReorderList(reorder));
  const summaries = $derived(inventories.map((inventory) => summarizeInventory(inventory)));

  onMount(() => {
    inventories = SOURCE_IDS.flatMap((source) => {
      const result = readLoadResult(source);
      return result ? [result] : [];
    });
  });

  function downloadReorderList(): void {
    const blob = new Blob([reorderText], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `spoolsync-reorder-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(href);
    status = `Downloaded a list of ${reorder.length} low-stock ${reorder.length === 1 ? "spool" : "spools"}.`;
  }
</script>

<section aria-labelledby="tools-title">
  <header>
    <h1 class="page-heading" id="tools-title">Inventory tools</h1>
    <p class="page-description">
      Run quick checks on the files loaded in this browser. These tools only read your inventory;
      you choose separately what to change or export.
    </p>
  </header>

  {#if totalSpools === 0}
    <section class="empty-state tools-empty">
      <h2 class="section-heading">Load an inventory to get started</h2>
      <p>Health checks and reorder suggestions use the export files you have loaded in this tab.</p>
      <a class="button" href="#/load">Load inventories</a>
    </section>
  {:else}
    <section class="tool-summary" aria-label="Loaded inventory summary">
      <article><span>Inventories</span><strong>{inventories.length}</strong></article>
      <article><span>Spools checked</span><strong>{totalSpools}</strong></article>
      <article><span>Need a data check</span><strong>{health.affected}</strong></article>
      <article><span>Running low</span><strong>{reorder.length}</strong></article>
    </section>

    <div class="tools-grid">
      <section class="tool-card" aria-labelledby="health-title">
        <div class="tool-heading">
          <div>
            <p class="eyebrow">DATA QUALITY</p>
            <h2 class="section-heading" id="health-title">Inventory health</h2>
          </div>
          <span class:good={health.affected === 0} class="health-pill">
            {health.affected === 0 ? "Looks good" : `${health.affected} to review`}
          </span>
        </div>
        <p class="tool-description">
          Checks for missing details and weight values that may need attention. One spool can have
          more than one issue.
        </p>
        {#if issues.length}
          <ul class="metric-list">
            {#each issues as entry (entry.issue)}
              <li><span>{HEALTH_LABELS[entry.issue]}</span><strong>{entry.count}</strong></li>
            {/each}
          </ul>
        {:else}
          <div class="tool-empty-note">No missing fields or invalid weight values were found.</div>
        {/if}
      </section>

      <section class="tool-card" aria-labelledby="reorder-title">
        <div class="tool-heading">
          <div>
            <p class="eyebrow">RESTOCK PLANNING</p>
            <h2 class="section-heading" id="reorder-title">Running low</h2>
          </div>
          <span class="count-pill">{reorder.length}</span>
        </div>
        <p class="tool-description">
          Spools at or below 20% remaining, grouped by confirmed matches and ordered from emptiest
          first.
        </p>
        {#if reorder.length}
          <ul class="low-list">
            {#each reorder.slice(0, 6) as item (`${item.spool.source}:${item.spool.sourceId}`)}
              <li>
                <span><strong>{[item.spool.vendor, item.spool.material, item.spool.name].filter(Boolean).join(" ") || "Unlabelled spool"}</strong><small>{SOURCE_LABELS[item.spool.source]}</small></span>
                <strong>{item.spool.remainingWeight === null ? "Weight unknown" : `${Math.round(item.spool.remainingWeight)} g left`}</strong>
              </li>
            {/each}
          </ul>
          {#if reorder.length > 6}<p class="more-note">Showing 6 of {reorder.length}. The downloaded list includes every low spool.</p>{/if}
          <button class="button secondary" type="button" onclick={downloadReorderList}>Download reorder list</button>
        {:else}
          <div class="tool-empty-note">No spools are at or below the low-stock threshold.</div>
        {/if}
      </section>
    </div>

    <section class="inventory-breakdown section-block" aria-labelledby="inventory-breakdown-title">
      <div class="section-intro"><h2 class="section-heading" id="inventory-breakdown-title">Inventories in this tab</h2><p>Each loaded export is analyzed separately, even when a spool is also present in another service.</p></div>
      <ul class="metric-list">
        {#each summaries as summary (summary.source)}
          <li><span>{SOURCE_LABELS[summary.source]}</span><strong>{summary.spools} {summary.spools === 1 ? "spool" : "spools"} · {summary.runningLow} low</strong></li>
        {/each}
      </ul>
    </section>
  {/if}

  <p class="status" role="status" aria-live="polite">{status}</p>
</section>

<style>
  .tools-empty { margin-top: 28px; }
  .tool-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 26px 0 18px; }
  .tool-summary article { display: grid; gap: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); padding: 15px 17px; }
  .tool-summary span, .tool-heading .eyebrow { color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: .08em; }
  .tool-summary strong { font-size: 25px; letter-spacing: -.04em; }
  .tools-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .tool-card { min-width: 0; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); padding: 20px; }
  .tool-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .eyebrow { margin: 0 0 7px; }
  .tool-description { min-height: 42px; margin: 10px 0 16px; color: var(--muted); font-size: 13px; line-height: 1.55; }
  .health-pill, .count-pill { display: inline-flex; min-height: 28px; align-items: center; border-radius: 999px; background: #f3f1ee; padding: 0 10px; color: var(--muted); font-size: 12px; font-weight: 700; white-space: nowrap; }
  .health-pill.good { background: #e8f4ec; color: var(--green); }
  .count-pill { background: var(--orange-soft); color: var(--orange-dark); }
  .metric-list, .low-list { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
  .metric-list li, .low-list li { display: flex; min-height: 43px; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--line); font-size: 13px; }
  .metric-list strong, .low-list > li > strong { color: var(--ink); font-size: 12px; text-align: end; }
  .tool-empty-note { border-radius: 9px; background: #f7f5f2; padding: 16px; color: var(--muted); font-size: 13px; }
  .low-list li { min-height: 54px; }
  .low-list li > span { display: grid; gap: 3px; min-width: 0; }
  .low-list li > span strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
  .low-list small { color: var(--muted); font-size: 11px; }
  .tool-card .button { margin-top: 12px; }
  .inventory-breakdown { margin-top: 20px; }
  @media (max-width: 760px) { .tool-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tools-grid { grid-template-columns: 1fr; } .tool-description { min-height: 0; } }
  @media (max-width: 440px) { .tool-card { padding: 16px; } .low-list li { align-items: flex-start; flex-direction: column; gap: 5px; padding-block: 10px; } .low-list > li > strong { text-align: start; } }
</style>
