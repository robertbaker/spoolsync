<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import {
    importReportCsv,
    isCleanImport,
    type ImportReport,
    type ImportReportEntry,
  } from "@spoolsync/core/workflow";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";

  /**
   * What happened to every row of a file: rows read, skipped or adjusted rows with reasons, and
   * notes about the file. Built from the importer's own warnings, so it agrees with what was
   * loaded. A caller that supplies `lead` (the column mapper's dry run) says what happened itself.
   */
  let {
    report,
    fileName,
    lead,
    summaryLabel = tr("app.report.summaryLabel"),
    open = false,
  }: {
    report: ImportReport;
    fileName: string;
    lead?: string;
    summaryLabel?: string;
    open?: boolean;
  } = $props();

  /** Rows shown on screen; the downloaded CSV always has every one. */
  const VISIBLE_ROWS = 50;

  const summary = $derived.by(() => {
    const parts = [
      tr("app.report.read", { count: report.rowsRead }),
      tr("app.report.loaded", { count: report.spoolsLoaded }),
    ];
    if (report.skipped.length)
      parts.push(tr("app.report.skipped", { count: report.skipped.length }));
    if (report.changed.length)
      parts.push(tr("app.report.adjusted", { count: report.changed.length }));
    return parts.join(" · ");
  });
  const clean = $derived(isCleanImport(report));
  const tables = $derived(
    [
      {
        caption: lead ? tr("app.report.skippedLead") : tr("app.report.skippedRows"),
        entries: report.skipped,
      },
      { caption: tr("app.report.changedRows"), entries: report.changed },
    ].filter((table) => table.entries.length > 0),
  );

  const shown = (entries: readonly ImportReportEntry[]) => entries.slice(0, VISIBLE_ROWS);

  function downloadReport(): void {
    download(
      `spoolsync-import-report-${report.source}-${new Date().toISOString().slice(0, 10)}.csv`,
      `﻿${importReportCsv(report)}`,
      "text/csv",
    );
  }
</script>

<Collapsible.Root class="import-report" {open}>
  <Collapsible.Trigger class="report-trigger">{summaryLabel} · {summary}</Collapsible.Trigger>
  <Collapsible.Panel class="report-body">
    <p>
      {#if lead}
        {lead}
      {:else}
        {tr("app.report.readAs", { file: fileName, service: SOURCE_LABELS[report.source] })}
        {clean ? tr("app.report.clean") : tr("app.report.unlisted")}
      {/if}
      {#if report.unknownWeight}
        {tr(lead ? "app.report.noWeightWould" : "app.report.noWeight", {
          count: report.unknownWeight,
        })}
      {/if}
    </p>
    {#each tables as table (table.caption)}
      <div class="report-table">
        <table>
          <caption>
            {table.caption}
          </caption>
          <thead>
            <tr>
              <th scope="col">{tr("app.report.where")}</th>
              <th scope="col">{tr("app.report.why")}</th>
            </tr>
          </thead>
          <tbody>
            {#each shown(table.entries) as entry, index (index)}
              <tr>
                <th scope="row">{entry.location}</th>
                <td>{entry.reason}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if table.entries.length > VISIBLE_ROWS}
          <p class="more">
            {tr("app.report.more", { count: table.entries.length - VISIBLE_ROWS })}
          </p>
        {/if}
      </div>
    {/each}
    {#if report.warnings.length}
      <p class="notes-title">{tr("app.report.notes")}</p>
      <ul>
        {#each report.warnings as warning, index (index)}<li>{warning}</li>{/each}
      </ul>
    {/if}
    <ButtonRoot class="report-download" onclick={downloadReport}>
      {tr("app.report.download")}
    </ButtonRoot>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.import-report) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 0.78rem;
    margin-block-start: 0.5rem;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.import-report:hover) {
    border-color: var(--line-strong);
  }
  :global(.report-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-variant-numeric: tabular-nums;
    font-weight: 640;
    padding: 0.55rem 0.78rem;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.report-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.report-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 0.95rem;
    font-weight: 600;
    flex: none;
  }
  :global(.report-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.report-trigger:focus-visible),
  :global(.report-download:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.report-body) {
    display: grid;
    gap: 0.6rem;
    padding: 0 0.78rem 0.78rem;
  }
  p {
    margin: 0;
    line-height: 1.5;
    color: var(--muted);
  }
  .report-table {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    max-block-size: 15rem;
    overflow: auto;
  }
  table {
    border-collapse: collapse;
    inline-size: 100%;
    text-align: start;
  }
  caption {
    background: var(--surface-subtle);
    font-weight: 650;
    padding: 0.4rem 0.6rem;
    text-align: start;
    color: var(--ink);
  }
  thead th {
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  th,
  td {
    border-block-start: 1px solid var(--line);
    padding: 0.35rem 0.6rem;
    text-align: start;
    vertical-align: top;
  }
  tbody th {
    font-weight: 620;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }
  .more {
    color: var(--muted);
    padding: 0.35rem 0.6rem;
    font-size: 0.74rem;
  }
  .notes-title {
    font-weight: 650;
    color: var(--ink);
  }
  ul {
    margin: 0;
    padding-inline-start: 1.1rem;
    color: var(--muted);
  }
  :global(.report-download) {
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-weight: 640;
    justify-self: start;
    min-block-size: 36px;
    padding: 0.35rem 0.78rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  :global(.report-download:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
  }
</style>
