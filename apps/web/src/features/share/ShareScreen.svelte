<script lang="ts">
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
  import { formatMoney, formatWeight } from "@spoolsync/web-shared/features/units/units";
  import { localDay } from "@spoolsync/web-shared/i18n";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { loadMatchDecisions, readStockHistory } from "../insights/browser-storage";
  import { loadLowStockPolicy } from "../inventory/low-stock-storage";
  import { isSampleInventory } from "../sources/sample-data";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import { spoolLabel } from "../workshop/scan-messages";
  import {
    canCopyImage,
    canShareImage,
    cardPng,
    copyImage,
    shareImage,
    svgDataUrl,
  } from "./card-export";
  import { CARD_STYLES, cardStyle, renderCard, type CardStyle } from "./card-svg";

  let { inventories, params }: { inventories: readonly LoadResult[]; params: URLSearchParams } =
    $props();

  const KINDS = [{ id: "filament" }, { id: "totals" }, { id: "detailed" }] as const;
  const OPTION_LIMIT = 200;

  let kind = $state<(typeof KINDS)[number]["id"]>("filament");
  let sampleStatus = $state("");

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }
  let pickedStyle = $state<CardStyle | null>(null);
  let pickedSpool = $state<{ key: string; requested: string | null }>();
  let search = $state("");
  let showPrice = $state(false);
  let showBrands = $state(true);
  let status = $state("");

  const encodedCard = $derived(params.get("c"));
  const linked = $derived(encodedCard !== null);
  const received = $derived(encodedCard === null ? null : decodeShare(encodedCard));
  const style = $derived((linked ? null : pickedStyle) ?? cardStyle(params.get("s")));
  const spools = $derived(inventories.flatMap((inventory) => inventory.spools));
  const requestedSpool = $derived(params.get("spool"));
  const missingRequestedSpool = $derived(
    requestedSpool !== null && !spools.some((spool) => spoolKey(spool) === requestedSpool),
  );
  const matchingSpools = $derived.by(() => {
    const query = search.trim().toLocaleLowerCase();
    return query ? spools.filter((spool) => matchesSpoolSearch(spool, query)) : spools;
  });
  const chosen = $derived.by(() => {
    const key = pickedSpool?.requested === requestedSpool ? pickedSpool.key : requestedSpool;
    // A search that no longer lists the choice moves the preview to the first match.
    const selected = key ? matchingSpools.find((spool) => spoolKey(spool) === key) : undefined;
    return selected ?? matchingSpools[0] ?? null;
  });
  const matches = $derived.by(() => {
    const options = matchingSpools.slice(0, OPTION_LIMIT);
    if (chosen && !options.includes(chosen)) options[OPTION_LIMIT - 1] = chosen;
    return options;
  });

  const data = $derived.by((): ShareData | null => {
    if (linked) return received;
    if (missingRequestedSpool || !spools.length) return null;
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
      trend: isSampleInventory([...inventories])
        ? []
        : combinedTrend(readStockHistory()).map((point) => point.totalGrams),
      date: localDay(),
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
      status = error instanceof Error ? error.message : tr("app.share.failed");
    }
  }

  const downloadPng = () =>
    act(async () => {
      download(
        `${filename}.png`,
        new Uint8Array(await (await cardPng(card!)).arrayBuffer()),
        "image/png",
      );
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
      return tr("app.share.copied");
    });
  const sendImage = () =>
    act(async () => ((await shareImage(card!, `${filename}.png`)) ? tr("app.share.shared") : ""));
  const copyLink = () =>
    act(async () => {
      const encoded = encodeShare(data!);
      if (encoded.length > MAX_SHARE_LENGTH) return tr("app.share.tooLarge");
      const query = new URLSearchParams({ c: encoded, s: style });
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/share?${query}`);
      return tr("app.share.linkCopied");
    });
</script>

<section class="share" aria-labelledby="share-title">
  <header>
    <h1 class="page-heading" id="share-title">
      {linked ? tr("app.page.sharedCard") : tr("app.nav.share")}
    </h1>
    <p class="page-description">
      {linked ? tr("app.share.receivedText") : tr("app.share.intro")}
    </p>
  </header>

  {#if linked && !received}
    <div class="empty-state" role="alert">
      <strong>{tr("app.share.badLink")}</strong>
      <p>{tr("app.share.badLinkText")}</p>
      <a class="button" href="#/share">{tr("app.share.makeOwnCard")}</a>
    </div>
  {:else if !linked && missingRequestedSpool}
    <div class="empty-state" role="status">
      <strong>{tr("app.share.missingSpool")}</strong>
      <a class="button" href="#/share">{tr("app.share.makeOwnCard")}</a>
    </div>
  {:else if !linked && !spools.length}
    <div class="empty-state">
      <strong>{tr("app.share.noSpools")}</strong>
      <p>{tr("app.share.noSpoolsText")}</p>
      <div class="button-row">
        <a class="button" href="#/load">{tr("app.share.addSources")}</a>
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>
          {tr("app.load.start.trySamples")}
        </ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </div>
  {:else}
    <div
      class={["share-layout", { single: linked, "preview-first": !linked && kind === "filament" }]}
    >
      {#if !linked}
        <div class="controls card-panel">
          <fieldset>
            <legend>{tr("app.share.what")}</legend>
            <div class="choices">
              {#each KINDS as option (option.id)}
                <label>
                  <input type="radio" name="share-kind" value={option.id} bind:group={kind} />{tr(
                    `app.share.kind.${option.id}`,
                  )}
                </label>
              {/each}
            </div>
          </fieldset>
          {#if kind === "filament"}
            <div class="fields">
              <label>
                {tr("app.share.search")}<input
                  type="search"
                  enterkeyhint="search"
                  autocomplete="off"
                  placeholder={tr("app.share.searchHint")}
                  bind:value={search}
                  onkeydown={(event) => {
                    if (event.key === "Escape" && search) {
                      event.preventDefault();
                      search = "";
                    }
                  }}
                />
              </label>
              <label>
                {tr("app.share.spool")}
                <select
                  value={chosen ? spoolKey(chosen) : ""}
                  disabled={!matches.length}
                  aria-describedby={matches.length ? undefined : "share-no-match"}
                  onchange={(event) =>
                    (pickedSpool = { key: event.currentTarget.value, requested: requestedSpool })
                  }
                >
                  {#each matches as spool (spoolKey(spool))}
                    <option value={spoolKey(spool)}>{spoolLabel(spool)} ({spool.sourceId})</option>
                  {/each}
                </select>
              </label>
              {#if !matches.length}
                <p class="hint no-match" id="share-no-match" role="status">
                  {tr("app.plan.noMatch")}
                </p>
              {/if}
            </div>
            <fieldset>
              <legend>{tr("app.share.style")}</legend>
              <div class="choices">
                {#each CARD_STYLES as option (option.id)}
                  <label>
                    <input
                      type="radio"
                      name="share-style"
                      value={option.id}
                      checked={style === option.id}
                      onchange={() => (pickedStyle = option.id)}
                    />
                    {tr(`app.share.style.${option.id}`)}
                  </label>
                {/each}
              </div>
            </fieldset>
          {/if}
          <fieldset>
            <legend>{tr("app.share.privacy")}</legend>
            <div class="choices">
              <label>
                <input type="checkbox" bind:checked={showPrice} />{kind === "filament"
                  ? tr("app.share.price")
                  : tr("app.share.spend")}
              </label>
              {#if kind === "detailed"}
                <label>
                  <input type="checkbox" bind:checked={showBrands} />{tr("app.share.brands")}
                </label>
              {/if}
            </div>
            <p class="hint">{tr("app.share.never")}</p>
          </fieldset>
        </div>
      {/if}

      <div class="share-output">
        {#if card}
          <figure class="preview">
            <img
              src={svgDataUrl(card.svg)}
              width={card.width}
              height={card.height}
              alt={card.description}
            />
          </figure>

          <div class="button-row">
            <ButtonRoot class="button" onclick={downloadPng}>{tr("app.share.png")}</ButtonRoot>
            <ButtonRoot class="button secondary" onclick={downloadSvg}>
              {tr("app.share.svg")}
            </ButtonRoot>
            {#if canCopyImage()}
              <ButtonRoot class="button secondary" onclick={copyPng}>
                {tr("app.share.copyImage")}
              </ButtonRoot>
            {/if}
            {#if canShareImage()}
              <ButtonRoot class="button secondary" onclick={sendImage}>
                {tr("app.share.share")}
              </ButtonRoot>
            {/if}
            <ButtonRoot class="button secondary" onclick={copyLink}>
              {tr("app.share.copyLink")}
            </ButtonRoot>
            {#if linked}
              <a class="button outline" href="#/share">{tr("app.share.makeOwn")}</a>
            {/if}
          </div>
          <p class="hint" role="status">{status}</p>
          <p class="hint">
            {#each
              tr("app.share.linkNote", { hash: "\u0000" }).split("\u0000") as part, index (index)
            }
              {#if index}<code>#</code>{/if}{part}
            {/each}{onThisComputer ? tr("app.share.localNote") : ""}
          </p>
        {:else}
          <div class="empty-state">
            <p>{tr("app.plan.noMatch")}</p>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .share {
    display: grid;
    gap: 14px;
  }
  .share-layout {
    display: grid;
    gap: 20px;
    align-items: start;
  }
  .share-output {
    display: grid;
    gap: 14px;
    min-inline-size: 0;
  }
  @media (min-width: 960px) {
    .share-layout:not(.single) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    }
    /* The card stays in view while the long option list is scrolled. */
    .share-layout:not(.single) .share-output {
      position: sticky;
      inset-block-start: 16px;
    }
  }
  /* On a phone the card would sit below every option, so it leads. Only the image moves: focus order is unchanged. */
  @media (max-width: 600px) {
    .preview-first .share-output {
      display: contents;
    }
    .preview-first .preview {
      order: -1;
    }
  }
  @media (pointer: coarse) {
    .choices label {
      min-block-size: 44px;
    }
  }
  .no-match {
    grid-column: 1 / -1;
    margin-block-start: -4px;
  }
  .card-panel {
    display: grid;
    gap: 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    box-shadow: var(--shadow-xs);
    min-inline-size: 0;
  }
  fieldset {
    min-inline-size: 0;
    margin: 0;
    border: 0;
    padding: 0;
  }
  legend,
  .fields label {
    font-size: 13.5px;
    font-weight: 650;
  }
  legend {
    margin-block-end: 6px;
    padding: 0;
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    font-size: 13.5px;
  }
  .choices label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-block-size: 32px;
    cursor: pointer;
  }
  .choices input {
    accent-color: var(--primary);
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: 12px;
  }
  .fields label {
    display: grid;
    gap: 6px;
    min-inline-size: 0;
  }
  .fields input,
  .fields select {
    min-block-size: 40px;
    inline-size: 100%;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding-block: 0.45rem;
    padding-inline-start: 12px;
    color: var(--ink);
    font-weight: 400;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .fields input:hover,
  .fields select:hover {
    border-color: var(--line-strong);
  }
  .fields input:focus-visible,
  .fields select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .fields input {
    padding-inline-end: 12px;
  }
  .preview {
    margin: 0;
    padding: clamp(1rem, 2.5vw, 1.75rem);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    background:
      radial-gradient(color-mix(in oklab, var(--ink) 8%, transparent) 1px, transparent 1px),
      var(--surface-sunken);
    background-size: 16px 16px;
    display: grid;
    place-items: center;
  }
  .preview img {
    display: block;
    inline-size: 100%;
    max-inline-size: 44rem;
    block-size: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-lg);
  }
  .share-output .button-row {
    gap: 6px;
  }
  .share-output .button-row :global(.button) {
    padding-inline: 14px;
    font-size: 13px;
  }
  .share-output .button-row :global(.button):focus-visible,
  .choices input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .hint {
    overflow-wrap: anywhere;
  }
  .hint code {
    overflow-wrap: anywhere;
  }
  @media (max-width: 600px) {
    .share-output .button-row :global(.button) {
      flex: 1 1 calc(50% - 6px);
      justify-content: center;
    }
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.5;
  }
</style>
