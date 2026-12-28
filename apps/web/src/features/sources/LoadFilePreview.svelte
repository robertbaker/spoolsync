<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { buildImportReport } from "@spoolsync/core/workflow";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import ImportReport from "./ImportReport.svelte";
  import { loadPreview } from "./load-sources";

  /**
   * A collapsed look at the first spools and notes of a loaded file, so a wrong match is easy to
   * spot.
   */
  let { result, fileName }: { result: LoadResult; fileName: string } = $props();

  const preview = $derived(loadPreview(result));
  const report = $derived(buildImportReport(result, fileName));
</script>

<Collapsible.Root class="file-preview">
  <Collapsible.Trigger class="file-preview-trigger">
    {tr("app.load.preview")}{preview.noteCount
      ? ` · ${tr("app.load.preview.notes", { count: preview.noteCount })}`
      : ""}
  </Collapsible.Trigger>
  <Collapsible.Panel class="preview-body">
    {#if preview.spools.length}
      <ul>
        {#each preview.spools as spool (spool.key)}
          <li>
            <span class="swatch" style:background-color={spool.color} aria-hidden="true"></span>
            <span class="label">{spool.label}</span>
            {#if spool.remaining}<span class="remaining">{spool.remaining}</span>{/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p>{tr("app.load.preview.none")}</p>
    {/if}
    {#if preview.more}<p class="muted">{tr("app.labels.more", { count: preview.more })}</p>{/if}
    {#each preview.notes as note, index (index)}<p>{note}</p>{/each}
  </Collapsible.Panel>
</Collapsible.Root>
<ImportReport {report} {fileName} />

<style>
  :global(.file-preview) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 0.78rem;
    margin-block-start: 0.5rem;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.file-preview:hover) {
    border-color: var(--line-strong);
  }
  :global(.file-preview-trigger) {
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
  :global(.file-preview-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.file-preview-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 0.95rem;
    font-weight: 600;
    flex: none;
  }
  :global(.file-preview-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.file-preview-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.preview-body) {
    display: grid;
    gap: 0.4rem;
    padding: 0 0.78rem 0.72rem;
  }
  ul {
    display: grid;
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    align-items: center;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    display: flex;
    gap: 0.5rem;
    min-inline-size: 0;
    padding: 0.3rem 0.55rem;
  }
  .swatch {
    background: var(--secondary);
    border: 1px solid color-mix(in oklab, var(--ink) 22%, transparent);
    border-radius: 50%;
    block-size: 0.85rem;
    flex: 0 0 0.85rem;
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 560;
  }
  .remaining {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    margin-inline-start: auto;
    white-space: nowrap;
  }
  p {
    margin: 0;
    line-height: 1.45;
    color: var(--muted);
  }
  .muted {
    color: var(--muted);
  }
</style>
