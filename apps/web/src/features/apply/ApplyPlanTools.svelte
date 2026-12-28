<script lang="ts">
  import { SOURCE_LABELS, type WritableSourceId } from "@spoolsync/core/core/model";
  import type { CliCommand } from "@spoolsync/core/workflow";
  import type { Snippet } from "svelte";

  import { copyText } from "../../browser/clipboard";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let {
    summary,
    cliCommand,
    fileSources,
    busy,
    disabled,
    onDownloadAll,
    history,
  }: {
    /** Selection undo/redo, shown on the same row as the copy actions. */
    history?: Snippet;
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
    copyStatus = (await copyText(summary()))
      ? tr("app.tools.summaryCopied")
      : tr("app.tools.summaryFailed");
  }

  async function copyCli(): Promise<void> {
    if (!cliCommand) return;
    const command = cliCommand();
    const copied = await copyText(command.text);
    copyStatus = !copied
      ? tr("app.tools.cliFailed")
      : command.caveats.length
        ? tr("app.tools.cliDiffers")
        : tr("app.tools.cliCopied");
    cliNotes = command.caveats.length ? command.caveats : [tr("app.tools.cliSame")];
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
      <p>
        {tr("app.tools.multi", {
          services: fileSources.map((source) => SOURCE_LABELS[source]).join(", "),
        })}
      </p>
      <ButtonRoot
        class="button"
        {disabled}
        aria-busy={downloading}
        onclick={() => void downloadAll()}
      >
        {downloading
          ? tr("app.tools.downloading")
          : tr("app.tools.downloadEvery", { count: fileSources.length })}
      </ButtonRoot>
    </div>
  {/if}
  <div class="plan-toolbar">
    {@render history?.()}
    <div class="button-row copy-row">
      <ButtonRoot class="button secondary" disabled={busy} onclick={() => void copySummary()}>
        {tr("app.tools.copySummary")}
      </ButtonRoot>
      {#if cliCommand}
        <ButtonRoot class="button secondary" disabled={busy} onclick={() => void copyCli()}>
          {tr("app.tools.copyCli")}
        </ButtonRoot>
      {/if}
    </div>
  </div>
  <div class="copy-status" role="status">
    {#if copyStatus}<p>{copyStatus}</p>{/if}
    {#each cliNotes as note, index (index)}<p class="note">{note}</p>{/each}
  </div>
</div>

<style>
  .plan-share {
    display: grid;
    gap: 10px;
    margin-block: 14px;
  }
  .download-all {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-subtle);
    box-shadow: var(--shadow-xs);
    padding: 13px 16px;
  }
  .download-all p {
    margin: 0;
    flex: 1 1 260px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .plan-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
  }
  .copy-status {
    display: grid;
    gap: 2px;
    justify-items: end;
    text-align: end;
  }
  .copy-status:empty {
    display: none;
  }
  .copy-status p {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  @media (max-width: 600px) {
    .copy-row :global(.button),
    .download-all :global(.button) {
      flex: 1 1 100%;
    }
    .plan-toolbar > :global(*) {
      flex: 1 1 100%;
    }
    .plan-toolbar :global(.apply-selection-history .button) {
      flex: 1 1 0;
    }
    .copy-status {
      justify-items: start;
      text-align: start;
    }
  }
  @media print {
    .plan-share {
      display: none;
    }
  }
</style>
