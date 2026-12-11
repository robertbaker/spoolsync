<script lang="ts">
  import { SOURCE_LABELS, type WritableSourceId } from "@spoolsync/core/core/model";
  import type { CliCommand } from "~/scripts/sync/cli-command";
  import { copyText } from "~/scripts/sync/clipboard";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { summary, cliCommand, fileSources, busy, disabled, onDownloadAll }: {
    /** Builds the plain-text plan summary when it is copied. */
    summary: () => string;
    /** Builds the equivalent CLI command; absent when the plan has no CLI form (health fixes). */
    cliCommand?: () => CliCommand;
    /** Sources whose changes download as files. */
    fileSources: readonly WritableSourceId[];
    busy: boolean;
    disabled: boolean;
    onDownloadAll: () => Promise<void>;
  } = $props();

  let copyStatus = $state("");
  let cliNotes = $state<string[]>([]);
  let downloading = $state(false);

  async function copySummary(): Promise<void> {
    copyStatus = (await copyText(summary())) ? "Plan summary copied." : "Could not copy the summary.";
  }

  async function copyCli(): Promise<void> {
    if (!cliCommand) return;
    const command = cliCommand();
    const copied = await copyText(command.text);
    copyStatus = !copied
      ? "Could not copy the command."
      : command.caveats.length
        ? "CLI command copied. It differs from this plan:"
        : "CLI command copied.";
    cliNotes = command.caveats.length
      ? command.caveats
      : ["The command reproduces this plan. Addresses, files and the output folder are placeholders; tokens come from environment variables."];
  }

  async function downloadAll(): Promise<void> {
    downloading = true;
    try {
      await onDownloadAll();
    } finally {
      downloading = false;
    }
  }
</script>

<div class="plan-share" data-print="hide">
  {#if fileSources.length > 1}
    <div class="download-all">
      <p>{fileSources.map((source) => SOURCE_LABELS[source]).join(", ")} have changes. Your browser may ask to allow multiple downloads.</p>
      <ButtonRoot class="button" {disabled} aria-busy={downloading} onclick={() => void downloadAll()}>
        {downloading ? "Downloading…" : `Download every changed file (${fileSources.length})`}
      </ButtonRoot>
    </div>
  {/if}
  <div class="button-row copy-row">
    <ButtonRoot class="button secondary" disabled={busy} onclick={() => void copySummary()}>Copy plan summary</ButtonRoot>
    {#if cliCommand}
      <ButtonRoot class="button secondary" disabled={busy} onclick={() => void copyCli()}>Copy equivalent CLI command</ButtonRoot>
    {/if}
  </div>
  <div class="copy-status" role="status">
    {#if copyStatus}<p>{copyStatus}</p>{/if}
    {#each cliNotes as note, index (index)}<p class="note">{note}</p>{/each}
  </div>
</div>

<style>
  .plan-share { display:grid; gap:10px; margin-block:14px; }
  .download-all { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px 14px; border:1px solid var(--line); border-radius:12px; corner-shape:squircle; background:var(--muted-bg); padding:12px 14px; }
  .download-all p { margin:0; flex:1 1 260px; color:var(--muted); font-size:13px; line-height:1.5; }
  .copy-row { justify-content:flex-end; }
  .copy-status { display:grid; gap:2px; justify-items:end; text-align:end; }
  .copy-status:empty { display:none; }
  .copy-status p { margin:0; color:var(--muted); font-size:12px; line-height:1.5; }
  @media (max-width:600px) {
    .copy-row :global(.button), .download-all :global(.button) { flex:1 1 100%; }
    .copy-status { justify-items:start; text-align:start; }
  }
  @media print { .plan-share { display:none; } }
</style>
