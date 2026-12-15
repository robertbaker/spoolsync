<script lang="ts">
  import { tr } from "../../i18n";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { importReportCsv, isCleanImport, type ImportReport, type ImportReportEntry } from "@spoolsync/core/workflow";
  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  /**
   * What happened to every row of a file: rows read, skipped or adjusted rows with reasons, and notes
   * about the file. Built from the importer's own warnings, so it agrees with what was loaded. A
   * caller that supplies `lead` (the column mapper's dry run) says what happened itself.
   */
  let { report, fileName, lead, summaryLabel = tr("app.report.summaryLabel"), open = false }: {
    report: ImportReport;
    fileName: string;
    lead?: string;
    summaryLabel?: string;
    open?: boolean;
  } = $props();

  /** Rows shown on screen; the downloaded CSV always has every one. */
  const VISIBLE_ROWS = 50;

  const summary = $derived.by(() => {
    const parts = [tr("app.report.read", { count: report.rowsRead }), tr("app.report.loaded", { count: report.spoolsLoaded })];
    if (report.skipped.length) parts.push(tr("app.report.skipped", { count: report.skipped.length }));
    if (report.changed.length) parts.push(tr("app.report.adjusted", { count: report.changed.length }));
    return parts.join(" · ");
  });
  const clean = $derived(isCleanImport(report));
  const tables = $derived(
    [
      { caption: lead ? tr("app.report.skippedLead") : tr("app.report.skippedRows"), entries: report.skipped },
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
        {tr("app.report.readAs", { file: fileName, service: SOURCE_LABELS[report.source] })} {clean ? tr("app.report.clean") : tr("app.report.unlisted")}
      {/if}
      {#if report.unknownWeight}
        {tr(lead ? "app.report.noWeightWould" : "app.report.noWeight", { count: report.unknownWeight })}
      {/if}
    </p>
    {#each tables as table (table.caption)}
      <div class="report-table">
        <table>
          <caption>{table.caption}</caption>
          <thead><tr><th scope="col">{tr("app.report.where")}</th><th scope="col">{tr("app.report.why")}</th></tr></thead>
          <tbody>
            {#each shown(table.entries) as entry, index (index)}
              <tr><th scope="row">{entry.location}</th><td>{entry.reason}</td></tr>
            {/each}
          </tbody>
        </table>
        {#if table.entries.length > VISIBLE_ROWS}
          <p class="more">{tr("app.report.more", { count: table.entries.length - VISIBLE_ROWS })}</p>
        {/if}
      </div>
    {/each}
    {#if report.warnings.length}
      <p class="notes-title">{tr("app.report.notes")}</p>
      <ul>
        {#each report.warnings as warning, index (index)}<li>{warning}</li>{/each}
      </ul>
    {/if}
    <ButtonRoot class="report-download" onclick={downloadReport}>{tr("app.report.download")}</ButtonRoot>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.import-report) { background: var(--canvas); border: 1px solid var(--line); border-radius: 10px; font-size: .78rem; margin-block-start: .5rem; }
  :global(.report-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; cursor: pointer; font: inherit; font-weight: 620; padding: .5rem .7rem; text-align: start; }
  :global(.report-trigger:focus-visible), :global(.report-download:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.report-body) { display: grid; gap: .55rem; padding: 0 .75rem .75rem; }
  p { margin: 0; line-height: 1.5; }
  .report-table { max-block-size: 15rem; overflow: auto; }
  table { border-collapse: collapse; inline-size: 100%; text-align: start; }
  caption { font-weight: 620; padding-block-end: .25rem; text-align: start; }
  thead th { color: var(--muted); font-weight: 600; }
  th, td { border-block-start: 1px solid var(--line); padding: .25rem .6rem .25rem 0; text-align: start; vertical-align: top; }
  tbody th { font-weight: 600; white-space: nowrap; }
  .more { color: var(--muted); }
  .notes-title { font-weight: 620; }
  ul { margin: 0; padding-inline-start: 1.1rem; }
  :global(.report-download) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-weight: 620; justify-self: start; min-block-size: 36px; padding: .35rem .7rem; }
  :global(.report-download:hover) { border-color: var(--primary); }
</style>
