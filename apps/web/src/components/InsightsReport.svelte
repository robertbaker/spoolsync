<script lang="ts">
  import { tick } from "svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { uniqueSpools } from "@spoolsync/core/workflow";
  import {
    buildInventoryReport,
    reportCsv,
    reportFilename,
    reportMarkdown,
    reportNotes,
    summaryLines,
    type InventoryReport,
    type ReportFormat,
  } from "~/lib/inventory-report";
  import { loadLowStockPolicy } from "~/lib/low-stock";
  import { formatMoney, formatWeight, readDisplaySettings } from "~/lib/units";
  import { reportDocument, reportElement } from "~/scripts/load/report-panel";
  import { download } from "~/scripts/sync/presentation";

  import { loadMatchDecisions } from "../lib/insights-browser";

  let { inventories }: { inventories: readonly LoadResult[] } = $props();

  let includeArchived = $state(false);
  let status = $state("");
  let previewOpen = $state(false);

  /** Prints only the report preview: the sheet is opened and everything else is hidden while printing. */
  async function printReport(): Promise<void> {
    previewOpen = true;
    await tick();
    document.body.dataset.printing = "report";
    const finish = () => delete document.body.dataset.printing;
    addEventListener("afterprint", finish, { once: true });
    try {
      window.print();
    } catch {
      removeEventListener("afterprint", finish);
      finish();
      status = "Printing is not available in this browser.";
    }
  }

  const format: ReportFormat = (() => {
    const unit = readDisplaySettings().weightUnit;
    return { unit, weight: (grams) => formatWeight(grams, unit), money: (amount) => formatMoney(amount) };
  })();

  const report = $derived.by((): InventoryReport | null => {
    try {
      return buildInventoryReport(
        uniqueSpools(inventories, loadMatchDecisions()),
        loadLowStockPolicy(),
        new Date(),
        { includeArchived },
      );
    } catch {
      return null;
    }
  });
  const empty = $derived(!report || (report.spools === 0 && report.archived === 0));

  function save(extension: "html" | "md" | "csv"): void {
    if (!report) return;
    try {
      const name = reportFilename(report, extension);
      if (extension === "md") download(name, reportMarkdown(report, format), "text/markdown");
      // A byte-order mark makes Excel read the file as UTF-8, so accented names survive.
      else if (extension === "csv") download(name, `﻿${reportCsv(report, format)}`, "text/csv");
      else download(name, reportDocument(reportElement(report, format, "inventory-report")), "text/html");
      status = `Downloaded ${name}.`;
    } catch {
      status = "Could not create the report file.";
    }
  }
</script>

<h2 class="section-heading" id="insights-report-title">Inventory report</h2>
<p class="note">
  Totals by material and brand, what is running low, and what your spools cost. Linked spools count once.
  Nothing leaves this browser.
</p>
<div class="actions">
  <ButtonRoot disabled={empty} onclick={() => save("html")}>Download HTML</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={() => save("md")}>Download Markdown</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={() => save("csv")}>Download CSV</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={printReport}>Print</ButtonRoot>
</div>
<label class="archived"><input type="checkbox" bind:checked={includeArchived} /> Include archived spools</label>

{#if !report}
  <p class="note" role="alert">Could not build the report.</p>
{:else}
  <Collapsible.Root class="preview" bind:open={previewOpen}>
    <Collapsible.Trigger class="preview-trigger">View report</Collapsible.Trigger>
    <Collapsible.Panel>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="sheet report-print" role="region" aria-label="Report preview" tabindex="0">
      <p class="note">
        Generated {report.generatedAt.slice(0, 10)} from {report.services.join(", ") || "no services"}.
      </p>
      <h3>Summary</h3>
      <dl>
        {#each summaryLines(report, format) as [name, value] (name)}
          <dt>{name}</dt><dd>{value}</dd>
        {/each}
      </dl>
      {#each [["By material", "Material", report.byMaterial], ["By brand", "Brand", report.byBrand]] as const as [title, column, rows] (title)}
        <h3>{title}</h3>
        <table>
          <caption class="visually-hidden">Remaining filament {title.toLowerCase()}</caption>
          <thead><tr><th scope="col">{column}</th><th scope="col" class="num">Spools</th><th scope="col" class="num">Left</th><th scope="col" class="num">Spent</th></tr></thead>
          <tbody>
            {#each rows as row (row.label)}
              <tr>
                <th scope="row">{row.label}</th>
                <td class="num">{row.spools.toLocaleString()}</td>
                <td class="num">{format.weight(row.remainingGrams)}</td>
                <td class="num">{row.spend === null ? "–" : format.money(row.spend)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/each}
      <h3>Running low</h3>
      {#if report.low.length}
        <table>
          <caption class="visually-hidden">Spools running low</caption>
          <thead><tr><th scope="col">Spool</th><th scope="col">Brand</th><th scope="col" class="num">Left</th><th scope="col" class="num">Percent</th><th scope="col">Location</th></tr></thead>
          <tbody>
            {#each report.low as row, index (index)}
              <tr>
                <th scope="row">{row.label}</th>
                <td>{row.brand}</td>
                <td class="num">{format.weight(row.remainingGrams)}</td>
                <td class="num">{row.percent === null ? "–" : `${row.percent}%`}</td>
                <td>{row.location ?? ""}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="note">Nothing is running low.</p>
      {/if}
      <ul class="notes">
        {#each reportNotes(report) as note (note)}<li>{note}</li>{/each}
      </ul>
    </div>
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}
<p class="visually-hidden" role="status">{status}</p>

<style>
  @media print {
    :global(body[data-printing="report"] *) { visibility: hidden; }
    :global(body[data-printing="report"] .report-print), :global(body[data-printing="report"] .report-print *) { visibility: visible; }
    :global(body[data-printing="report"] .report-print) { position: absolute; inset: 0 auto auto 0; inline-size: 100%; max-block-size: none; overflow: visible; border: 0; background: white; color: black; }
  }
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-block-start: 12px; }
  .actions :global(button) { min-block-size: 36px; border: 1px solid var(--line-strong); border-radius: 9px; corner-shape: squircle; background: var(--paper); padding: 0 12px; color: var(--ink); cursor: pointer; font: inherit; font-size: 13px; font-weight: 650; }
  .actions :global(button:hover:not(:disabled)) { background: var(--secondary); }
  .actions :global(button:disabled) { cursor: not-allowed; opacity: .55; }
  .actions :global(button:focus-visible), :global(.preview-trigger:focus-visible), .sheet:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .archived { display: flex; align-items: center; gap: 8px; margin-block-start: 12px; font-size: 13px; }
  .archived input { inline-size: 16px; block-size: 16px; accent-color: var(--primary); }
  :global(.preview) { margin-block-start: 12px; }
  :global(.preview-trigger) { display: inline-flex; align-items: center; min-block-size: 36px; border: 0; background: transparent; padding: 0; cursor: pointer; color: var(--accent-text); font: inherit; font-size: 13px; font-weight: 650; }
  .sheet { overflow-x: auto; margin-block-start: 8px; border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 12px 14px; }
  h3 { margin: 16px 0 6px; font-size: 14px; font-weight: 700; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; }
  table { inline-size: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-block-end: 1px solid var(--line); padding: 5px 10px 5px 0; text-align: start; }
  thead th { color: var(--muted); font-size: 12px; font-weight: 600; }
  tbody th { font-weight: 600; }
  .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .notes { margin: 12px 0 0; padding-inline-start: 1.2rem; color: var(--muted); font-size: 12px; }
</style>
