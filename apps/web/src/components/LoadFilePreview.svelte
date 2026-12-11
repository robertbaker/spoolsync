<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { buildImportReport } from "@spoolsync/core/workflow";
  import { loadPreview, plural } from "../lib/load-sources";
  import ImportReport from "./ImportReport.svelte";
  import { Collapsible } from "./starwind-primitives/collapsible";

  /** A collapsed look at the first spools and notes of a loaded file, so a wrong match is easy to spot. */
  let { result, fileName }: { result: LoadResult; fileName: string } = $props();

  const preview = $derived(loadPreview(result));
  const report = $derived(buildImportReport(result, fileName));
</script>

<Collapsible.Root class="file-preview">
  <Collapsible.Trigger class="file-preview-trigger">Preview{preview.noteCount ? ` · ${plural(preview.noteCount, "note")}` : ""}</Collapsible.Trigger>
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
      <p>This file has no spools.</p>
    {/if}
    {#if preview.more}<p class="muted">and {preview.more} more</p>{/if}
    {#each preview.notes as note, index (index)}<p>{note}</p>{/each}
  </Collapsible.Panel>
</Collapsible.Root>
<ImportReport {report} {fileName} />

<style>
  :global(.file-preview) { background: var(--canvas); border: 1px solid var(--line); border-radius: 10px; font-size: .78rem; margin-block-start: .5rem; }
  :global(.file-preview-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; cursor: pointer; font: inherit; font-weight: 620; padding: .5rem .7rem; text-align: start; }
  :global(.file-preview-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.preview-body) { display: grid; gap: .35rem; padding: 0 .75rem .65rem; }
  ul { display: grid; gap: .2rem; list-style: none; margin: 0; padding: 0; }
  li { align-items: center; display: flex; gap: .5rem; min-inline-size: 0; }
  .swatch { background: var(--secondary); border: 1px solid var(--line-strong); border-radius: 50%; block-size: .85rem; flex: 0 0 .85rem; }
  .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .remaining { color: var(--muted); margin-inline-start: auto; white-space: nowrap; }
  p { margin: 0; line-height: 1.45; }
  .muted { color: var(--muted); }
</style>
