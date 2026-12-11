<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import {
    headerSignature,
    isMapField,
    isWeightUnit,
    MAP_FIELDS,
    mappingForHeaders,
    suggestMapping,
    validateMapping,
    WEIGHT_UNITS,
    type ColumnMapping,
    type MapField,
    type MapWeightUnit,
  } from "@spoolsync/core/import-mapper/fields";
  import type { ConvertResult, SourceTable } from "@spoolsync/core/import-mapper/convert";
  import type { ImportReport as ImportReportData } from "@spoolsync/core/workflow";
  import { forgetColumnMapping, readSavedMapping, saveColumnMapping } from "~/lib/import-mapper/store";
  import { download } from "~/scripts/sync/presentation";
  import {
    convertedFilename,
    describeMappingNote,
    describeMappingProblem,
    MAP_FIELD_LABELS,
    WEIGHT_UNIT_LABELS,
  } from "../lib/load-import-mapper";
  import { plural } from "../lib/load-sources";
  import ImportReport from "./ImportReport.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";

  /**
   * The column mapper for a file SpoolSync does not recognise. The person matches its columns to
   * SpoolSync fields and sees a dry run; the converted Spoolman-format CSV can then be loaded as a
   * Spoolman file inventory or downloaded. Nothing is loaded or sent until they choose.
   */
  let { file, replacesSpoolman = false, onLoad, onClose }: {
    file: File;
    /** A Spoolman inventory is loaded now, so loading the converted file replaces it. */
    replacesSpoolman?: boolean;
    onLoad: (csv: string) => void;
    onClose: () => void;
  } = $props();

  const MAX_FILE_BYTES = 20 * 1024 * 1024;
  let dialog = $state<HTMLDialogElement>();
  let title = $state<HTMLHeadingElement>();
  let table = $state.raw<SourceTable | null>(null);
  let readError = $state("");
  let mapping = $state<ColumnMapping>({});
  let unit = $state<MapWeightUnit>("g");
  let restored = $state(false);
  let remember = $state(true);
  let checking = $state(false);
  let convertError = $state("");
  let dry = $state.raw<{ conversion: ConvertResult; report: ImportReportData } | null>(null);
  let signature = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let opener: HTMLElement | null = null;
  let convert: typeof import("@spoolsync/core/import-mapper/convert") | null = null;
  let dryRun: typeof import("@spoolsync/core/import-mapper/report") | null = null;

  const check = $derived(table ? validateMapping(mapping, table.headers) : null);
  const rows = $derived(
    table && convert
      ? table.headers.map((header, index) => ({
          header,
          id: `mapper-field-${index}`,
          samples: convert!.sampleValues(table!, header),
        }))
      : [],
  );
  const ready = $derived(!checking && dry !== null && dry.conversion.spoolCount > 0 && !check?.problems.length);

  const fieldFor = (header: string): MapField | "" =>
    MAP_FIELDS.find((field) => mapping[field] === header) ?? "";

  function assign(header: string, value: string): void {
    const next: ColumnMapping = { ...mapping };
    for (const field of MAP_FIELDS) if (next[field] === header) delete next[field];
    // A field takes one column, so the column that had it goes back to "ignore".
    if (isMapField(value)) next[value] = header;
    mapping = next;
  }

  function recompute(): void {
    checking = false;
    convertError = "";
    dry = null;
    if (!table || !convert || !dryRun || check?.problems.length) return;
    try {
      const conversion = convert.convertToSpoolmanCsv(table, mapping, { weightUnit: unit });
      const { report } = dryRun.dryRunConversion(conversion, file.name);
      dry = { conversion, report };
    } catch (error) {
      convertError = `Could not read this file: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  // Large files take a moment to convert, so a burst of changes converts once.
  $effect(() => {
    void mapping;
    void unit;
    if (!table) return;
    checking = true;
    clearTimeout(timer);
    timer = setTimeout(recompute, table.rows.length > 2000 ? 250 : 60);
  });

  function rememberChoice(): void {
    if (remember) saveColumnMapping(signature, mapping, unit);
    else forgetColumnMapping(signature);
  }

  function loadConverted(): void {
    if (!ready || !dry) return;
    rememberChoice();
    onLoad(dry.conversion.csv);
    dialog?.close();
  }

  function downloadConverted(): void {
    if (!ready || !dry) return;
    rememberChoice();
    // A byte-order mark makes Excel read the file as UTF-8, so accented names survive.
    download(convertedFilename(file.name), `﻿${dry.conversion.csv}`, "text/csv");
  }

  onMount(() => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    title?.focus();
    void (async () => {
      try {
        // Loaded on demand: the parser and converter are only needed when a file is not recognised.
        [convert, dryRun] = await Promise.all([
          import("@spoolsync/core/import-mapper/convert"),
          import("@spoolsync/core/import-mapper/report"),
        ]);
        if (file.size > MAX_FILE_BYTES) throw new Error("The file is larger than 20 MB.");
        const parsed = convert.parseSourceTable(await file.text());
        signature = headerSignature(parsed.headers);
        const saved = readSavedMapping(signature);
        const savedMapping = saved ? mappingForHeaders(saved.mapping, parsed.headers) : {};
        restored = Object.keys(savedMapping).length > 0;
        mapping = restored ? savedMapping : suggestMapping(parsed.headers, parsed.rows);
        unit = saved?.unit ?? "g";
        table = parsed;
      } catch (error) {
        readError = `Could not read this file: ${error instanceof Error ? error.message : String(error)}`;
      }
    })();
  });

  onDestroy(() => {
    clearTimeout(timer);
    if (opener?.isConnected) opener.focus();
  });
</script>

<dialog
  bind:this={dialog}
  class="mapper-dialog"
  aria-labelledby="mapper-title"
  onclose={onClose}
  onclick={(event) => { if (event.target === dialog) dialog?.close(); }}
>
  <div class="mapper-body">
    <h2 id="mapper-title" bind:this={title} tabindex="-1">Map columns</h2>
    <p class="muted">
      Match each column in your file to a SpoolSync field. The converted file loads as a Spoolman file
      inventory, or you can download it as a Spoolman CSV. Nothing is loaded until you choose.
    </p>

    {#if readError}
      <p class="problem" role="alert">{readError}</p>
    {:else if !table}
      <p class="muted" role="status">Reading {file.name}…</p>
    {:else}
      <p class="file-info">{file.name}: {plural(table.rows.length, "row")}, {plural(table.headers.length, "column")}</p>
      <p class="muted small">
        {restored ? "Using the mapping you saved for this column layout." : "Suggested from the column names. Check each one before you continue."}
      </p>

      <div class="mapping-table">
        <table>
          <caption class="visually-hidden">Map columns</caption>
          <thead>
            <tr><th scope="col">Column in your file</th><th scope="col">Example values</th><th scope="col">SpoolSync field</th></tr>
          </thead>
          <tbody>
            {#each rows as row (row.id)}
              <tr>
                <th scope="row"><label for={row.id}>{row.header}</label></th>
                <td class="samples">{row.samples.length ? row.samples.join(" · ") : "—"}</td>
                <td>
                  <select id={row.id} value={fieldFor(row.header)} onchange={(event) => assign(row.header, event.currentTarget.value)}>
                    <option value="">Ignore this column</option>
                    {#each MAP_FIELDS as field (field)}
                      <option value={field}>{MAP_FIELD_LABELS[field]}</option>
                    {/each}
                  </select>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="options">
        <label>
          Weights in this file are in
          <select value={unit} onchange={(event) => { if (isWeightUnit(event.currentTarget.value)) unit = event.currentTarget.value; }}>
            {#each WEIGHT_UNITS as value (value)}<option {value}>{WEIGHT_UNIT_LABELS[value]}</option>{/each}
          </select>
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={remember} />
          Remember this mapping for files with the same columns
        </label>
      </div>

      <div aria-live="polite">
        {#if check?.problems.length}
          <p class="problem">Fix these first</p>
          <ul class="problem">
            {#each check.problems as problem, index (index)}<li>{describeMappingProblem(problem)}</li>{/each}
          </ul>
        {/if}
        {#if check?.notes.length}
          <p class="notes-title">Worth knowing</p>
          <ul class="muted">
            {#each check.notes as note (note)}<li>{describeMappingNote(note)}</li>{/each}
          </ul>
        {/if}
        {#if checking && !check?.problems.length}
          <p class="muted small">Checking the converted file…</p>
        {:else if convertError}
          <p class="problem">{convertError}</p>
        {:else if dry}
          <ImportReport
            report={dry.report}
            fileName={file.name}
            open
            summaryLabel="Dry run"
            lead={`Nothing was loaded. ${dry.report.spoolsLoaded} of ${plural(dry.report.rowsRead, "row")} would load from the converted file.`}
          />
        {/if}
      </div>
      {#if replacesSpoolman}
        <p class="muted small">Loading replaces the Spoolman inventory that is loaded now.</p>
      {/if}
    {/if}

    <div class="actions">
      <ButtonRoot class="mapper-button" onclick={() => dialog?.close()}>Cancel</ButtonRoot>
      <ButtonRoot class="mapper-button" disabled={!ready} onclick={downloadConverted}>Download Spoolman CSV</ButtonRoot>
      <ButtonRoot class="mapper-button primary" disabled={!ready} onclick={loadConverted}>Load as Spoolman file</ButtonRoot>
    </div>
  </div>
</dialog>

<style>
  .mapper-dialog { background: var(--paper); border: 1px solid var(--line); border-radius: 16px; color: var(--ink); inline-size: min(48rem, calc(100% - 2rem)); margin: auto; max-block-size: 88dvh; padding: 0; }
  .mapper-dialog::backdrop { background: rgb(0 0 0 / .3); }
  .mapper-body { display: grid; gap: .7rem; max-block-size: 88dvh; overflow-y: auto; padding: clamp(1rem, 3vw, 1.5rem); }
  h2 { font-size: 1.2rem; font-weight: 680; letter-spacing: -.02em; margin: 0; }
  h2:focus { outline: none; }
  p, ul { margin: 0; }
  ul { padding-inline-start: 1.1rem; }
  .muted { color: var(--muted); font-size: .85rem; line-height: 1.5; }
  .small { font-size: .78rem; }
  .file-info { font-size: .88rem; font-weight: 620; overflow-wrap: anywhere; }
  .problem { color: var(--danger); font-size: .84rem; font-weight: 600; }
  .notes-title { font-size: .84rem; font-weight: 620; margin-block-start: .4rem; }
  .mapping-table { overflow-x: auto; }
  table { border-collapse: collapse; font-size: .84rem; inline-size: 100%; }
  th, td { border-block-start: 1px solid var(--line); padding: .45rem .6rem .45rem 0; text-align: start; vertical-align: top; }
  thead th { border-block-start: 0; color: var(--muted); font-size: .74rem; font-weight: 600; }
  tbody th { font-weight: 600; overflow-wrap: anywhere; }
  .samples { color: var(--muted); font-size: .78rem; overflow-wrap: anywhere; }
  select { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .82rem; min-block-size: 38px; padding: .35rem .5rem; inline-size: 100%; }
  .options { align-items: center; display: flex; flex-wrap: wrap; gap: .6rem 1.5rem; font-size: .84rem; }
  .options label { align-items: center; display: flex; flex-wrap: wrap; gap: .5rem; }
  .options select { inline-size: auto; }
  .check input { accent-color: var(--primary); block-size: 1rem; inline-size: 1rem; }
  .actions { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; margin-block-start: .4rem; }
  :global(.mapper-button) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 10px; color: var(--ink); cursor: pointer; font: inherit; font-size: .84rem; font-weight: 640; min-block-size: 42px; padding: .5rem .9rem; }
  :global(.mapper-button:hover:not(:disabled)) { border-color: var(--primary); }
  :global(.mapper-button.primary) { background: var(--primary); border-color: var(--primary); color: var(--primary-foreground); }
  :global(.mapper-button:disabled) { cursor: not-allowed; opacity: .6; }
  :global(.mapper-button:focus-visible), select:focus-visible, input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .visually-hidden { clip-path: inset(50%); block-size: 1px; inline-size: 1px; overflow: hidden; position: absolute; white-space: nowrap; }
  @media (max-width: 520px) {
    .actions { flex-direction: column-reverse; align-items: stretch; }
    thead { display: none; }
    tr { display: grid; border-block-start: 1px solid var(--line); padding-block: .4rem; }
    th, td { border: 0; padding: .15rem 0; }
  }
</style>
