<script lang="ts">
  import { tr } from "../lib/i18n";
  import type { ReferenceFilament } from "@spoolsync/core/core/reference";

  import { buyLinks, dryingText, recordFacts, referenceName, safeLink, visitorRegion } from "../lib/reference-presentation";
  import ReferenceSwatch from "./ReferenceSwatch.svelte";

  /** A catalog record: photo, color, name, facts, drying advice and where to buy. */
  let { reference, facts = true }: { reference: ReferenceFilament; facts?: boolean } = $props();
  const name = $derived(referenceName(reference, true));
  const shops = $derived(buyLinks(reference, visitorRegion(globalThis.navigator?.language)));
  const drying = $derived(dryingText(reference));
  const detail = $derived(recordFacts(reference));
  const product = $derived(safeLink(reference.url));
  const source = $derived(safeLink(reference.sourceUrl));
</script>

<div class="record" data-record={reference.id}>
  {#if safeLink(reference.imageUrl)}
    <img src={reference.imageUrl} alt={tr("app.ref.photo", { name })} width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
  {/if}
  <ReferenceSwatch hex={reference.colorHex} />
  <div class="text">
    <p class="name">{name}</p>
    {#if facts}<p>{detail || tr("app.ref.noDetails")}</p>{/if}
    {#if drying}<p>{drying}</p>{/if}
    {#if shops.length}
      <p>{tr("app.ref.whereToBuy")}
        {#each shops as shop, index (shop.url)}{index ? ", " : ""}<a href={shop.url} target="_blank" rel="noopener noreferrer">{shop.store}</a>{shop.elsewhere ? tr("app.ref.notListing", { item: shop.elsewhere }) : ""}{/each}
      </p>
    {/if}
    {#if product || source}
      <p class="links">
        {#if product}<a href={product} target="_blank" rel="noopener noreferrer">{tr("app.ref.product")}</a>{/if}
        {#if source}<a href={source} target="_blank" rel="noopener noreferrer">{tr("app.ref.viewOn", { provider: reference.providerLabel })}</a>{/if}
      </p>
    {/if}
  </div>
</div>

<style>
  .record { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; }
  img { inline-size: 40px; block-size: 40px; flex: none; border: 1px solid var(--line); border-radius: 6px; object-fit: cover; }
  .text { display: grid; gap: 2px; min-inline-size: 0; color: var(--muted); }
  .text p { margin: 0; overflow-wrap: anywhere; }
  .name { color: var(--ink); font-weight: 650; }
  .links { display: flex; flex-wrap: wrap; gap: 10px; }
  a { color: var(--accent-text); text-decoration: underline; text-underline-offset: 2px; }
</style>
