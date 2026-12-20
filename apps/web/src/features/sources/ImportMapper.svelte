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
  import { forgetColumnMapping, readSavedMapping, saveColumnMapping } from "./column-map-storage";
  import { download } from "../../browser/file-download";
  import {
    convertedFilename,
    describeMappingNote,
    describeMappingProblem,
    mapFieldLabel,
    weightUnitLabel,
  } from "./load-import-mapper";
  import { tr } from "../../i18n";
  import ImportReport from "./ImportReport.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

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
      convertError = tr("map.readError", { message: error instanceof Error ? error.message : String(error) });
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
        if (file.size > MAX_FILE_BYTES) throw new Error(tr("app.map.tooLarge"));
        const parsed = convert.parseSourceTable(await file.text());
        signature = headerSignature(parsed.headers);
        const saved = readSavedMapping(signature);
        const savedMapping = saved ? mappingForHeaders(saved.mapping, parsed.headers) : {};
        restored = Object.keys(savedMapping).length > 0;
        mapping = restored ? savedMapping : suggestMapping(parsed.headers, parsed.rows);
        unit = saved?.unit ?? "g";
        table = parsed;
      } catch (error) {
        readError = tr("map.readError", { message: error instanceof Error ? error.message : String(error) });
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
    <h2 id="mapper-title" bind:this={title} tabindex="-1">{tr("map.title")}</h2>
    <p class="muted">{tr("app.map.intro")}</p>

    {#if readError}
      <p class="problem" role="alert">{readError}</p>
    {:else if !table}
      <p class="muted" role="status">{tr("app.map.reading", { file: file.name })}</p>
    {:else}
      <p class="file-info">{tr("map.fileInfo", { file: file.name, rows: table.rows.length, columns: table.headers.length })}</p>
      <p class="muted small">
        {restored ? tr("map.restored") : tr("app.map.suggested")}
      </p>

      <div class="mapping-table">
        <table>
          <caption class="visually-hidden">{tr("map.title")}</caption>
          <thead>
            <tr><th scope="col">{tr("map.column")}</th><th scope="col">{tr("map.sample")}</th><th scope="col">{tr("map.field")}</th></tr>
          </thead>
          <tbody>
            {#each rows as row (row.id)}
              <tr>
                <th scope="row"><label for={row.id}>{row.header}</label></th>
                <td class="samples">{row.samples.length ? row.samples.join(" · ") : "—"}</td>
                <td>
                  <select id={row.id} value={fieldFor(row.header)} onchange={(event) => assign(row.header, event.currentTarget.value)}>
                    <option value="">{tr("map.ignore")}</option>
                    {#each MAP_FIELDS as field (field)}
                      <option value={field}>{mapFieldLabel(field)}</option>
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
          {tr("map.unit")}
          <select value={unit} onchange={(event) => { if (isWeightUnit(event.currentTarget.value)) unit = event.currentTarget.value; }}>
            {#each WEIGHT_UNITS as value (value)}<option {value}>{weightUnitLabel(value)}</option>{/each}
          </select>
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={remember} />
          {tr("map.remember")}
        </label>
      </div>

      <div aria-live="polite">
        {#if check?.problems.length}
          <p class="problem">{tr("map.problems")}</p>
          <ul class="problem">
            {#each check.problems as problem, index (index)}<li>{describeMappingProblem(problem)}</li>{/each}
          </ul>
        {/if}
        {#if check?.notes.length}
          <p class="notes-title">{tr("map.warnings")}</p>
          <ul class="muted">
            {#each check.notes as note (note)}<li>{describeMappingNote(note)}</li>{/each}
          </ul>
        {/if}
        {#if checking && !check?.problems.length}
          <p class="muted small">{tr("app.map.checking")}</p>
        {:else if convertError}
          <p class="problem">{convertError}</p>
        {:else if dry}
          <ImportReport
            report={dry.report}
            fileName={file.name}
            open
            summaryLabel={tr("map.dry.title")}
            lead={tr("map.dry.lead", { loaded: dry.report.spoolsLoaded, rows: dry.report.rowsRead })}
          />
        {/if}
      </div>
      {#if replacesSpoolman}
        <p class="muted small">{tr("app.map.replaces")}</p>
      {/if}
    {/if}

    <div class="actions">
      <ButtonRoot class="mapper-button" onclick={() => dialog?.close()}>{tr("map.cancel")}</ButtonRoot>
      <ButtonRoot class="mapper-button" disabled={!ready} onclick={downloadConverted}>{tr("map.download")}</ButtonRoot>
      <ButtonRoot class="mapper-button primary" disabled={!ready} onclick={loadConverted}>{tr("app.map.load")}</ButtonRoot>
    </div>
  </div>
</dialog>

<style>
  .mapper-dialog {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 16px;
    corner-shape: squircle;
    color: var(--ink);
    inline-size: min(48rem, calc(100% - 2rem));
    margin: auto;
    max-block-size: 88dvh;
    overflow: clip;
    overscroll-behavior: contain;
    padding: 0;
    box-shadow: 0 24px 60px color-mix(in oklab, var(--ink) 22%, transparent);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }
  .mapper-dialog[open] { opacity: 1; }
  @starting-style { .mapper-dialog[open] { opacity: 0; } }
  .mapper-dialog::backdrop {
    background: rgb(0 0 0 / 0);
    backdrop-filter: blur(2px);
    transition-property: background-color, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }
  .mapper-dialog[open]::backdrop { background: rgb(0 0 0 / .3); }
  @starting-style { .mapper-dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
  @media (prefers-reduced-motion: no-preference) {
    .mapper-dialog { transform: translateY(6px) scale(0.985); }
    .mapper-dialog[open] { transform: translateY(0) scale(1); }
    @starting-style { .mapper-dialog[open] { transform: translateY(6px) scale(0.985); } }
  }
  @media (prefers-reduced-motion: reduce) {
    .mapper-dialog,
    .mapper-dialog::backdrop { transition-duration: 0.1s; }
  }
  .mapper-body { display: grid; gap: .7rem; max-block-size: 88dvh; overflow-y: auto; overscroll-behavior: contain; padding: clamp(1rem, 3vw, 1.5rem); }
  h2 { font-size: 1.2rem; font-weight: 680; letter-spacing: -.02em; margin: 0; }
  h2:focus { outline: none; }
  p, ul { margin: 0; }
  ul { padding-inline-start: 1.1rem; }
  .muted { color: var(--muted); font-size: .85rem; line-height: 1.5; }
  .small { font-size: .78rem; }
  .file-info { font-size: .88rem; font-weight: 620; overflow-wrap: anywhere; }
  .problem { color: var(--danger); font-size: .84rem; font-weight: 600; }
  .notes-title { font-size: .84rem; font-weight: 620; margin-block-start: .4rem; }
  .mapping-table { overflow-x: auto; overscroll-behavior-x: contain; }
  table { border-collapse: collapse; font-size: .84rem; inline-size: 100%; }
  th, td { border-block-start: 1px solid var(--line); padding: .45rem .6rem .45rem 0; text-align: start; vertical-align: top; }
  thead th { border-block-start: 0; color: var(--muted); font-size: .74rem; font-weight: 600; }
  tbody th { font-weight: 600; overflow-wrap: anywhere; }
  .samples { color: var(--muted); font-size: .78rem; overflow-wrap: anywhere; }
  select { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .82rem; min-block-size: 38px; padding-block: .35rem; padding-inline-start: .6rem; inline-size: 100%; }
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
