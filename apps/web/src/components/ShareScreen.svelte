<script lang="ts">
  import { tr } from "../lib/i18n";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import {
    MAX_SHARE_LENGTH,
    combinedTrend,
    decodeShare,
    encodeShare,
    filamentShare,
    inventoryShare,
    matchesSpoolSearch,
    spoolKey,
    type ShareData,
  } from "@spoolsync/core/workflow";
  import { loadLowStockPolicy } from "~/lib/low-stock";
  import { isSampleInventory } from "~/lib/sample-data";
  import { formatMoney, formatWeight } from "~/lib/units";
  import { download } from "~/scripts/sync/presentation";

  import { loadMatchDecisions, readStockHistory } from "../lib/insights-browser";
  import { canCopyImage, canShareImage, cardPng, copyImage, shareImage, svgDataUrl } from "../lib/share/card-export";
  import { CARD_STYLES, cardStyle, renderCard, type CardStyle } from "../lib/share/card-svg";
  import { spoolLabel } from "../lib/workshop-scan";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { inventories, params }: { inventories: readonly LoadResult[]; params: URLSearchParams } = $props();

  const KINDS = [
    { id: "filament", label: "Filament card" },
    { id: "totals", label: "Inventory totals" },
    { id: "detailed", label: "Detailed stats" },
  ] as const;
  const OPTION_LIMIT = 200;

  let kind = $state<(typeof KINDS)[number]["id"]>("filament");
  let pickedStyle = $state<CardStyle | null>(null);
  let pickedSpool = $state<string | null>(null);
  let search = $state("");
  let showPrice = $state(false);
  let showBrands = $state(true);
  let status = $state("");

  const linked = $derived(params.get("c"));
  const received = $derived(linked ? decodeShare(linked) : null);
  const style = $derived(pickedStyle ?? cardStyle(params.get("s")));
  const spools = $derived(inventories.flatMap((inventory) => inventory.spools));
  const matches = $derived.by(() => {
    const query = search.trim().toLocaleLowerCase();
    return (query ? spools.filter((spool) => matchesSpoolSearch(spool, query)) : spools).slice(0, OPTION_LIMIT);
  });
  const chosen = $derived.by(() => {
    const key = pickedSpool ?? params.get("spool");
    // A search that no longer lists the choice moves the preview to the first match.
    return matches.find((spool) => spoolKey(spool) === key) ?? matches[0] ?? null;
  });

  const data = $derived.by((): ShareData | null => {
    if (linked) return received;
    if (!spools.length) return null;
    if (kind === "filament") {
      if (!chosen) return null;
      const price = showPrice && chosen.price !== null ? formatMoney(chosen.price) : null;
      return filamentShare(chosen, price);
    }
    return inventoryShare(inventories, loadMatchDecisions(), {
      detailed: kind === "detailed",
      brands: showBrands,
      formatSpend: showPrice ? formatMoney : undefined,
      rule: loadLowStockPolicy(),
      // Sample data is never recorded, so the stored history is not about it.
      trend: isSampleInventory([...inventories]) ? [] : combinedTrend(readStockHistory()).map((point) => point.totalGrams),
      date: new Date().toLocaleDateString("en-CA"),
    });
  });
  const card = $derived(data ? renderCard(data, style, (grams) => formatWeight(grams)) : null);
  const filename = $derived(`spoolsync-${data?.kind === "stats" ? "inventory" : `${style}-card`}`);
  const onThisComputer = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

  async function act(run: () => Promise<string>): Promise<void> {
    status = "";
    try {
      status = await run();
    } catch (error) {
      status = error instanceof Error ? error.message : "That did not work.";
    }
  }

  const downloadPng = () =>
    act(async () => {
      download(`${filename}.png`, new Uint8Array(await (await cardPng(card!)).arrayBuffer()), "image/png");
      return "";
    });
  const downloadSvg = () =>
    act(async () => {
      download(`${filename}.svg`, card!.svg, "image/svg+xml");
      return "";
    });
  const copyPng = () =>
    act(async () => {
      await copyImage(card!);
      return "Image copied.";
    });
  const sendImage = () =>
    act(async () => ((await shareImage(card!, `${filename}.png`)) ? "Shared." : ""));
  const copyLink = () =>
    act(async () => {
      const encoded = encodeShare(data!);
      if (encoded.length > MAX_SHARE_LENGTH) return "This card is too large for a link. Share the image instead.";
      const query = new URLSearchParams({ c: encoded, s: style });
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/share?${query}`);
      return "Link copied.";
    });
</script>

<section class="share" aria-labelledby="share-title">
  <header>
    <h1 class="page-heading" id="share-title">{linked ? tr("app.page.sharedCard") : tr("app.nav.share")}</h1>
    <p class="page-description">
      {linked
        ? "Someone shared this with you. It is read from the link, in this browser."
        : "Make a filament card or show off your shelf. Cards are drawn in this browser; nothing is uploaded."}
    </p>
  </header>

  {#if linked && !received}
    <div class="empty-state" role="alert">
      <strong>This link could not be read</strong>
      <p>It may be incomplete. Ask for it to be copied again.</p>
      <a class="button" href="#/share">Make your own card</a>
    </div>
  {:else if !card}
    <div class="empty-state">
      <strong>No spools loaded</strong>
      <p>Add an inventory first, then share any spool or your totals.</p>
      <a class="button" href="#/load">Add sources</a>
    </div>
  {:else}
    <div class="share-layout" class:single={linked}>
    {#if !linked}
      <div class="controls card-panel">
        <fieldset>
          <legend>What to share</legend>
          <div class="choices">
            {#each KINDS as option (option.id)}
              <label><input type="radio" name="share-kind" value={option.id} bind:group={kind} />{option.label}</label>
            {/each}
          </div>
        </fieldset>
        {#if kind === "filament"}
          <div class="fields">
            <label>Search spools<input type="search" autocomplete="off" placeholder="Brand, material, or color" bind:value={search} /></label>
            <label>
              Spool
              <select value={chosen ? spoolKey(chosen) : ""} onchange={(event) => (pickedSpool = event.currentTarget.value)}>
                {#each matches as spool (spoolKey(spool))}
                  <option value={spoolKey(spool)}>{spoolLabel(spool)} ({spool.sourceId})</option>
                {/each}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>Card style</legend>
            <div class="choices">
              {#each CARD_STYLES as option (option.id)}
                <label>
                  <input type="radio" name="share-style" value={option.id} checked={style === option.id} onchange={() => (pickedStyle = option.id)} />
                  {option.label}
                </label>
              {/each}
            </div>
          </fieldset>
        {/if}
        <fieldset>
          <legend>Privacy</legend>
          <div class="choices">
            <label><input type="checkbox" bind:checked={showPrice} />{kind === "filament" ? "Include price" : "Include total spend"}</label>
            {#if kind === "detailed"}
              <label><input type="checkbox" bind:checked={showBrands} />Include brand names</label>
            {/if}
          </div>
          <p class="hint">Locations, notes, lot numbers, and ids are never included.</p>
        </fieldset>
      </div>
    {/if}

    <div class="share-output">
    <figure class="preview">
      <img src={svgDataUrl(card.svg)} width={card.width} height={card.height} alt={card.description} />
    </figure>

    <div class="button-row">
      <ButtonRoot class="button" onclick={downloadPng}>Download PNG</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={downloadSvg}>Download SVG</ButtonRoot>
      {#if canCopyImage()}
        <ButtonRoot class="button secondary" onclick={copyPng}>Copy image</ButtonRoot>
      {/if}
      {#if canShareImage()}
        <ButtonRoot class="button secondary" onclick={sendImage}>Share…</ButtonRoot>
      {/if}
      <ButtonRoot class="button secondary" onclick={copyLink}>Copy link</ButtonRoot>
      {#if linked}
        <a class="button outline" href="#/share">Make your own</a>
      {/if}
    </div>
    <p class="hint" role="status">{status}</p>
    <p class="hint">
      A link holds the card’s contents after the <code>#</code>, which is not sent to a server. Anyone with the link can
      read it.{onThisComputer ? " This copy of SpoolSync runs on this computer, so its links only open here." : ""}
    </p>
    </div>
    </div>
  {/if}
</section>

<style>
  .share { display: grid; gap: 14px; }
  .share-layout { display: grid; gap: 20px; align-items: start; }
  .share-output { display: grid; gap: 14px; min-inline-size: 0; }
  @media (min-width: 960px) {
    .share-layout:not(.single) { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); }
  }
  .card-panel { display: grid; gap: 16px; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); padding: 20px; min-inline-size: 0; }
  fieldset { min-inline-size: 0; margin: 0; border: 0; padding: 0; }
  legend, .fields label { font-size: 13.5px; font-weight: 650; }
  legend { margin-block-end: 6px; padding: 0; }
  .choices { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13.5px; }
  .choices label { display: inline-flex; align-items: center; gap: 7px; min-block-size: 32px; cursor: pointer; }
  .choices input { accent-color: var(--primary); }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 12px; }
  .fields label { display: grid; gap: 6px; min-inline-size: 0; }
  .fields input, .fields select { min-block-size: 42px; inline-size: 100%; border: 1px solid var(--line-strong); border-radius: 9px; background: var(--paper); padding: 0 12px; color: var(--ink); font-weight: 400; }
  .preview { margin: 0; }
  .preview img { display: block; inline-size: 100%; max-inline-size: 44rem; block-size: auto; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; }
  .hint { margin: 0; color: var(--muted); font-size: 12.5px; line-height: 1.5; }
</style>
