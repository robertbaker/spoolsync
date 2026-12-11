<script lang="ts">
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
  import { clearSampleData, isSampleInventory } from "~/lib/sample-data";
  import { announceChange } from "~/scripts/load/state";
  import { copyText } from "~/scripts/sync/clipboard";
  import { appSampleLink } from "../lib/review-extras";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { loaded }: { loaded: ReadonlyMap<SourceId, LoadResult> } = $props();
  let status = $state("");
  const sample = $derived(loaded.size > 0 && isSampleInventory(loaded.values()));

  async function copyLink(): Promise<void> {
    status = (await copyText(appSampleLink(location.origin)))
      ? "Demo link copied."
      : "Could not copy the link. Your browser blocked the clipboard.";
  }

  function clearSamples(): void {
    clearSampleData([...loaded.keys()]);
    announceChange();
    location.hash = "/load";
  }
</script>

{#if sample}
  <section class="sample-notice" aria-labelledby="sample-notice-heading" data-print="hide">
    <h2 id="sample-notice-heading">You are looking at sample data</h2>
    <p>These inventories are invented so you can try matching and syncing. Nothing leaves this browser.</p>
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={() => void copyLink()}>Copy demo link</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={clearSamples}>Clear sample data</ButtonRoot>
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
