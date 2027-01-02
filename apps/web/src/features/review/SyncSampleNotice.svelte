<script lang="ts">
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";

  import { copyText } from "../../browser/clipboard";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { announceChange } from "../sources/load-state";
  import { clearSampleData, isSampleInventory } from "../sources/sample-data";
  import { appSampleLink } from "./sample-link";

  let { loaded }: { loaded: ReadonlyMap<SourceId, LoadResult> } = $props();
  let status = $state("");
  const sample = $derived(loaded.size > 0 && isSampleInventory(loaded.values()));

  async function copyLink(): Promise<void> {
    status = (await copyText(appSampleLink(location.origin)))
      ? tr("app.sample.copied")
      : tr("app.sample.copyFailed");
  }

  function clearSamples(): void {
    clearSampleData([...loaded.keys()]);
    announceChange();
    location.hash = "/load";
  }
</script>

{#if sample}
  <section class="sample-notice" aria-labelledby="sample-notice-heading" data-print="hide">
    <h2 id="sample-notice-heading">{tr("app.sample.title")}</h2>
    <p>{tr("app.sample.text")}</p>
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={() => void copyLink()}>
        {tr("app.sample.copy")}
      </ButtonRoot>
      <ButtonRoot class="button secondary" onclick={clearSamples}>
        {tr("app.sample.clear")}
      </ButtonRoot>
    </div>
    <p class="sample-status" role="status">{status}</p>
  </section>
{/if}

<style>
  .sample-notice {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 16px;
    margin-block: 14px;
    border: 1px solid color-mix(in oklab, var(--info) 32%, var(--line));
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--info) 8%, var(--paper));
    box-shadow: var(--shadow-xs);
    padding: 13px 16px;
  }
  h2 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 680;
    color: var(--info);
    grid-column: 1;
  }
  .button-row {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .button-row :global(.button) {
    min-block-size: 34px;
    padding-inline: 12px;
    font-size: 12.5px;
  }
  .sample-status {
    grid-column: 1 / -1;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .sample-status:empty {
    display: none;
  }
  @media (max-width: 700px) {
    .sample-notice {
      grid-template-columns: minmax(0, 1fr);
      margin-block: 8px;
      padding: 11px 12px;
    }
    .sample-notice p {
      font-size: 12px;
      line-height: 1.4;
    }
    .button-row {
      grid-column: 1;
      grid-row: auto;
      margin-block-start: 6px;
    }
    .button-row :global(.button) {
      flex: 1 1 120px;
      min-block-size: 32px;
      padding-inline: 10px;
      font-size: 12px;
    }
  }
  @media print {
    .sample-notice {
      display: none;
    }
  }
</style>
