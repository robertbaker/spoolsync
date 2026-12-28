<script lang="ts">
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
  } from "@spoolsync/core/workflow";
  import {
    formatMoney,
    formatWeight,
    readDisplaySettings,
  } from "@spoolsync/web-shared/features/units/units";
  import { tick } from "svelte";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr, trNumber } from "../../i18n";
  import { loadLowStockPolicy } from "../inventory/low-stock-storage";
  import { loadMatchDecisions } from "./browser-storage";
  import { reportDocument, reportElement } from "./report-document";

  let { inventories }: { inventories: readonly LoadResult[] } = $props();

  let includeArchived = $state(false);
  let status = $state("");
  let previewOpen = $state(false);

  /**
   * Prints only the report preview: the sheet is opened and everything else is hidden while
   * printing.
   */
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
      status = tr("app.ins.report.noPrint");
    }
  }

  const format: ReportFormat = (() => {
    const unit = readDisplaySettings().weightUnit;
    return {
      unit,
      weight: (grams) => formatWeight(grams, unit),
      money: (amount) => formatMoney(amount),
    };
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
      else
        download(
          name,
          reportDocument(reportElement(report, format, "inventory-report")),
          "text/html",
        );
      status = tr("app.ins.report.downloaded", { name });
    } catch {
      status = tr("app.ins.report.fileFailed");
    }
  }
</script>

<h2 class="section-heading" id="insights-report-title">{tr("app.ins.report.title")}</h2>
<p class="note">
  {tr("app.ins.report.hint")}
</p>
<div class="actions">
  <ButtonRoot disabled={empty} onclick={() => save("html")}>{tr("app.ins.report.html")}</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={() => save("md")}>{tr("app.ins.report.md")}</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={() => save("csv")}>{tr("app.ins.report.csv")}</ButtonRoot>
  <ButtonRoot disabled={empty} onclick={printReport}>{tr("app.ins.report.print")}</ButtonRoot>
</div>
<label class="archived">
  <input type="checkbox" bind:checked={includeArchived} /> {tr("app.ins.report.archived")}
</label>

{#if !report}
  <p class="note" role="alert">{tr("app.ins.report.failed")}</p>
{:else}
  <Collapsible.Root class="preview" bind:open={previewOpen}>
    <Collapsible.Trigger class="preview-trigger">{tr("app.ins.report.view")}</Collapsible.Trigger>
    <Collapsible.Panel>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="sheet report-print"
        role="region"
        aria-label={tr("app.ins.report.preview")}
        tabindex="0"
      >
        <p class="note">
          {tr("app.ins.report.generated", {
            date: report.generatedAt.slice(0, 10),
            services: report.services.join(", ") || tr("app.ins.report.noServices"),
          })}
        </p>
        <h3>{tr("app.ins.report.summary")}</h3>
        <dl>
          {#each summaryLines(report, format) as [name, value] (name)}
            <dt>{name}</dt>
            <dd>{value}</dd>
          {/each}
        </dl>
        {#each
          [
            [tr("views.group.material"), tr("app.chart.col.material"), report.byMaterial],
            [tr("views.group.vendor"), tr("app.chart.col.brand"), report.byBrand],
          ] as const as [title, column, rows] (title)
        }
          <h3>{title}</h3>
          <table>
            <caption class="visually-hidden">
              {tr("app.ins.report.remainingBy", { group: title.toLocaleLowerCase() })}
            </caption>
            <thead>
              <tr>
                <th scope="col">{column}</th>
                <th scope="col" class="num">{tr("app.chart.col.spools")}</th>
                <th scope="col" class="num">{tr("app.ins.report.left")}</th>
                <th scope="col" class="num">{tr("app.ins.report.spent")}</th>
              </tr>
            </thead>
            <tbody>
              {#each rows as row (row.label)}
                <tr>
                  <th scope="row">{row.label}</th>
                  <td class="num">{trNumber(row.spools)}</td>
                  <td class="num">{format.weight(row.remainingGrams)}</td>
                  <td class="num">{row.spend === null ? "–" : format.money(row.spend)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/each}
        <h3>{tr("app.ins.report.low")}</h3>
        {#if report.low.length}
          <table>
            <caption class="visually-hidden">
              {tr("app.ins.report.lowCaption")}
            </caption>
            <thead>
              <tr>
                <th scope="col">{tr("app.ins.col.spool")}</th>
                <th scope="col">{tr("app.chart.col.brand")}</th>
                <th scope="col" class="num">{tr("app.ins.report.left")}</th>
                <th scope="col" class="num">{tr("app.ins.report.percent")}</th>
                <th scope="col">{tr("app.ins.report.location")}</th>
              </tr>
            </thead>
            <tbody>
              {#each report.low as row, index (index)}
                <tr>
                  <th scope="row">{row.label}</th>
                  <td>{row.brand}</td>
                  <td class="num">{format.weight(row.remainingGrams)}</td>
                  <td class="num">
                    {row.percent === null ? "–" : tr("app.inv.percent", { percent: row.percent })}
                  </td>
                  <td>{row.location ?? ""}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="note">{tr("app.ins.report.nothingLow")}</p>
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
    :global(body[data-printing="report"] *) {
      visibility: hidden;
    }
    :global(body[data-printing="report"] .report-print),
    :global(body[data-printing="report"] .report-print *) {
      visibility: visible;
    }
    :global(body[data-printing="report"] .report-print) {
      position: absolute;
      inset: 0 auto auto 0;
      inline-size: 100%;
      max-block-size: none;
      overflow: visible;
      border: 0;
      background: white;
      color: black;
      box-shadow: none;
    }
  }
  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-block-start: 14px;
  }
  .actions :global(button) {
    min-block-size: 36px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: var(--paper);
    padding: 0 13px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .actions :global(button:hover:not(:disabled)) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }
  .actions :global(button:disabled) {
    cursor: not-allowed;
    border-color: var(--line);
    background: var(--secondary);
    color: var(--muted);
    box-shadow: none;
  }
  .actions :global(button:focus-visible),
  :global(.preview-trigger:focus-visible),
  .sheet:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .archived {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-block-start: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    padding: 6px 11px;
    color: var(--ink);
    font-size: 13px;
    font-weight: 550;
    cursor: pointer;
  }
  .archived input {
    inline-size: 16px;
    block-size: 16px;
    accent-color: var(--primary);
  }
  :global(.preview) {
    margin-block-start: 12px;
  }
  :global(.preview-trigger) {
    display: inline-flex;
    align-items: center;
    min-block-size: 36px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    padding: 0 4px;
    cursor: pointer;
    color: var(--accent-text);
    font: inherit;
    font-size: 13px;
    font-weight: 660;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  :global(.preview-trigger:hover) {
    text-decoration-thickness: 2px;
  }
  .sheet {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    margin-block-start: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 14px 16px;
    box-shadow: var(--shadow-xs);
  }
  h3 {
    margin: 16px 0 6px;
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 5px 18px;
    margin: 0;
    font-size: 13px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    color: var(--ink);
    font-weight: 660;
    font-variant-numeric: tabular-nums;
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th,
  td {
    border-block-end: 1px solid var(--line);
    padding: 6px 10px 6px 0;
    text-align: start;
  }
  thead th {
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  tbody th {
    color: var(--ink);
    font-weight: 600;
  }
  .num {
    text-align: end;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .notes {
    margin: 12px 0 0;
    padding-inline-start: 1.2rem;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  @media (max-width: 480px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
      gap: 2px;
    }
    dd {
      margin-block-end: 6px;
    }
  }
</style>
