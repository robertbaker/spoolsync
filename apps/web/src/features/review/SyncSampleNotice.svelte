<script lang="ts">
  import { tr } from "../../i18n";
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
  import { clearSampleData, isSampleInventory } from "../sources/sample-data";
  import { announceChange } from "../sources/load-state";
  import { copyText } from "../../browser/clipboard";
  import { appSampleLink } from "./sample-link";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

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
      <ButtonRoot class="button secondary" onclick={() => void copyLink()}>{tr("app.sample.copy")}</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={clearSamples}>{tr("app.sample.clear")}</ButtonRoot>
    </div>
    <p class="sample-status" role="status">{status}</p>
  </section>
{/if}

<style>
  .sample-notice { display:grid; gap:8px; margin-block:14px; border:1px solid color-mix(in oklab, var(--info) 35%, var(--line)); border-radius:12px; corner-shape:squircle; background:color-mix(in oklab, var(--info) 8%, var(--paper)); padding:12px 14px; }
  h2 { margin:0; font-size:14px; }
  p { margin:0; color:var(--muted); font-size:13px; line-height:1.5; }
  .sample-status:empty { display:none; }
  @media (max-width: 600px) { .button-row :global(.button) { flex:1 1 140px; } }
  @media print { .sample-notice { display:none; } }
</style>
