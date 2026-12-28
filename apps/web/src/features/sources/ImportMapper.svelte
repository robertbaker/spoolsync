<script lang="ts">
  import type { ConvertResult, SourceTable } from "@spoolsync/core/import-mapper/convert";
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
  import type { ImportReport as ImportReportData } from "@spoolsync/core/workflow";
  import { onDestroy, onMount } from "svelte";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { forgetColumnMapping, readSavedMapping, saveColumnMapping } from "./column-map-storage";
  import ImportReport from "./ImportReport.svelte";
  import {
    convertedFilename,
    describeMappingNote,
    describeMappingProblem,
    mapFieldLabel,
    weightUnitLabel,
  } from "./load-import-mapper";

  /**
   * The column mapper for a file SpoolSync does not recognise. The person matches its columns to
   * SpoolSync fields and sees a dry run; the converted Spoolman-format CSV can then be loaded as a
   * Spoolman file inventory or downloaded. Nothing is loaded or sent until they choose.
   */
  let {
    file,
    replacesSpoolman = false,
    onLoad,
    onClose,
  }: {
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
  const ready = $derived(
    !checking && dry !== null && dry.conversion.spoolCount > 0 && !check?.problems.length,
  );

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
      convertError = tr("map.readError", {
        message: error instanceof Error ? error.message : String(error),
      });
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
        readError = tr("map.readError", {
          message: error instanceof Error ? error.message : String(error),
        });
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
  onclick={(event) => {
    if (event.target === dialog) dialog?.close();
  }}
>
  <div class="mapper-body">
    <h2 id="mapper-title" bind:this={title} tabindex="-1">{tr("map.title")}</h2>
    <p class="muted">{tr("app.map.intro")}</p>

    {#if readError}
      <p class="problem" role="alert">{readError}</p>
    {:else if !table}
      <p class="muted" role="status">{tr("app.map.reading", { file: file.name })}</p>
    {:else}
      <p class="file-info">
        {tr("map.fileInfo", {
          file: file.name,
          rows: table.rows.length,
          columns: table.headers.length,
        })}
      </p>
      <p class="muted small">
        {restored ? tr("map.restored") : tr("app.map.suggested")}
      </p>

      <div class="mapping-table">
        <table>
          <caption class="visually-hidden">
            {tr("map.title")}
          </caption>
          <thead>
            <tr>
              <th scope="col">{tr("map.column")}</th>
              <th scope="col">{tr("map.sample")}</th>
              <th scope="col">{tr("map.field")}</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row (row.id)}
              <tr>
                <th scope="row"><label for={row.id}>{row.header}</label></th>
                <td class="samples">{row.samples.length ? row.samples.join(" · ") : "—"}</td>
                <td>
                  <select
                    id={row.id}
                    value={fieldFor(row.header)}
                    onchange={(event) => assign(row.header, event.currentTarget.value)}
                  >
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
          <select
            value={unit}
            onchange={(event) => {
              if (isWeightUnit(event.currentTarget.value)) unit = event.currentTarget.value;
            }}
          >
            {#each WEIGHT_UNITS as value (value)}
              <option {value}>{weightUnitLabel(value)}</option>
            {/each}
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
            {#each check.problems as problem, index (index)}
              <li>{describeMappingProblem(problem)}</li>
            {/each}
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
            lead={tr("map.dry.lead", {
              loaded: dry.report.spoolsLoaded,
              rows: dry.report.rowsRead,
            })}
          />
        {/if}
      </div>
      {#if replacesSpoolman}
        <p class="muted small">{tr("app.map.replaces")}</p>
      {/if}
    {/if}

    <div class="actions">
      <ButtonRoot class="mapper-button" onclick={() => dialog?.close()}>
        {tr("map.cancel")}
      </ButtonRoot>
      <ButtonRoot class="mapper-button" disabled={!ready} onclick={downloadConverted}>
        {tr("map.download")}
      </ButtonRoot>
      <ButtonRoot class="mapper-button primary" disabled={!ready} onclick={loadConverted}>
        {tr("app.map.load")}
      </ButtonRoot>
    </div>
  </div>
</dialog>

<style>
  .mapper-dialog {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    color: var(--ink);
    inline-size: min(48rem, calc(100% - 2rem));
    margin: auto;
    max-block-size: 88dvh;
    overflow: clip;
    overscroll-behavior: contain;
    padding: 0;
    box-shadow: var(--shadow-lg);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }
  .mapper-dialog[open] {
    opacity: 1;
  }
  @starting-style {
    .mapper-dialog[open] {
      opacity: 0;
    }
  }
  .mapper-dialog::backdrop {
    background: rgb(0 0 0 / 0);
    backdrop-filter: blur(4px);
    transition-property: background-color, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }
  .mapper-dialog[open]::backdrop {
    background: rgb(0 0 0 / 0.36);
  }
  @starting-style {
    .mapper-dialog[open]::backdrop {
      background: rgb(0 0 0 / 0);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .mapper-dialog {
      transform: translateY(6px) scale(0.985);
    }
    .mapper-dialog[open] {
      transform: translateY(0) scale(1);
    }
    @starting-style {
      .mapper-dialog[open] {
        transform: translateY(6px) scale(0.985);
      }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mapper-dialog,
    .mapper-dialog::backdrop {
      transition-duration: 0.1s;
    }
  }
  .mapper-body {
    display: grid;
    gap: 0.8rem;
    max-block-size: 88dvh;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: clamp(1.1rem, 3vw, 1.65rem);
  }
  h2 {
    font-size: 1.22rem;
    font-weight: 720;
    letter-spacing: -0.025em;
    margin: 0;
  }
  h2:focus {
    outline: none;
  }
  p,
  ul {
    margin: 0;
  }
  ul {
    padding-inline-start: 1.1rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
    line-height: 1.5;
  }
  .small {
    font-size: 0.78rem;
  }
  .file-info {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
    font-weight: 640;
    overflow-wrap: anywhere;
    padding: 0.5rem 0.75rem;
  }
  .problem {
    color: var(--danger);
    font-size: 0.84rem;
    font-weight: 600;
  }
  .notes-title {
    font-size: 0.84rem;
    font-weight: 650;
    margin-block-start: 0.4rem;
  }
  .mapping-table {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  table {
    border-collapse: collapse;
    font-size: 0.84rem;
    inline-size: 100%;
  }
  th,
  td {
    border-block-start: 1px solid var(--line);
    padding: 0.5rem 0.75rem;
    text-align: start;
    vertical-align: middle;
  }
  thead th {
    background: var(--surface-subtle);
    border-block-start: 0;
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  tbody tr {
    transition: background-color 120ms var(--ease-out);
  }
  tbody tr:hover {
    background: color-mix(in oklab, var(--secondary) 40%, transparent);
  }
  tbody th {
    font-weight: 640;
    overflow-wrap: anywhere;
  }
  .samples {
    color: var(--muted);
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }
  select {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    font: inherit;
    font-size: 0.82rem;
    min-block-size: 38px;
    padding-block: 0.35rem;
    padding-inline-start: 0.6rem;
    inline-size: 100%;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: var(--line-strong);
  }
  .options {
    align-items: center;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem 1.5rem;
    font-size: 0.84rem;
    padding: 0.65rem 0.85rem;
  }
  .options label {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-weight: 600;
  }
  .options select {
    inline-size: auto;
  }
  .check {
    cursor: pointer;
  }
  .check input {
    accent-color: var(--primary);
    block-size: 1rem;
    inline-size: 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    justify-content: flex-end;
    margin-block-start: 0.5rem;
    padding-block-start: 0.75rem;
    border-block-start: 1px solid var(--line);
  }
  :global(.mapper-button) {
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 650;
    min-block-size: 40px;
    padding: 0.5rem 0.95rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 160ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  :global(.mapper-button:hover:not(:disabled)) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    box-shadow: var(--shadow-sm);
  }
  :global(.mapper-button.primary) {
    background: var(--primary);
    border-color: color-mix(in oklab, var(--primary) 85%, black);
    color: var(--primary-foreground);
  }
  :global(.mapper-button.primary:hover:not(:disabled)) {
    background: var(--primary-hover);
    box-shadow: 0 4px 12px -2px color-mix(in oklab, var(--primary) 32%, transparent);
  }
  :global(.mapper-button:disabled) {
    cursor: not-allowed;
    opacity: 0.6;
    box-shadow: none;
  }
  :global(.mapper-button:focus-visible),
  input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .visually-hidden {
    clip-path: inset(50%);
    block-size: 1px;
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.mapper-button:not(:disabled):active) {
      scale: 0.975;
    }
  }
  @media (max-width: 520px) {
    .actions {
      flex-direction: column-reverse;
      align-items: stretch;
    }
    thead {
      display: none;
    }
    tr {
      display: grid;
      border-block-start: 1px solid var(--line);
      padding: 0.55rem 0.75rem;
    }
    tr:first-child {
      border-block-start: 0;
    }
    th,
    td {
      border: 0;
      padding: 0.15rem 0;
    }
  }
</style>
