<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import { formatReorderList, spoolKey, type ReorderItem } from "@spoolsync/core/workflow";
  import { SITE_URL } from "@spoolsync/web-shared/config/site";
  import { programsOf, type BuyLink } from "@spoolsync/web-shared/features/affiliates";
  import { formatWeight } from "@spoolsync/web-shared/features/units/units";
  import { onDestroy, tick } from "svelte";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { spoolHash } from "../command-palette/commands";
  import {
    groupByBrand,
    itemLabel,
    reorderCsv,
    reorderFilename,
    spoolBuyLinks,
  } from "./reorder-list";

  let { items }: { items: readonly ReorderItem[] } = $props();

  const PREVIEW_COUNT = 6;

  let showAll = $state(false);
  let printing = $state(false);
  let status = $state("");

  const groups = $derived(groupByBrand(items));
  /** The first few spools, emptiest-first within their brand, until the list is expanded. */
  const visible = $derived.by(() => {
    let room = showAll ? items.length : PREVIEW_COUNT;
    return groups.flatMap((group) => {
      const shown = group.items.slice(0, room);
      room -= shown.length;
      return shown.length ? [{ ...group, shown }] : [];
    });
  });
  // Each program's disclosure appears once, and only when one of its links is on the page.
  const disclosures = $derived(
    programsOf(
      visible.flatMap((group) => [
        ...group.links,
        ...group.shown.flatMap(({ spool }) => spoolBuyLinks(spool)),
      ]),
    ).map((program) => program.disclosure),
  );

  /** Shop links are `/go/…` paths served by the website's Worker, not by this app's origin. */
  const shopUrl = (link: BuyLink): string => new URL(link.url, SITE_URL).href;
  const brandName = (brand: string | null): string => brand ?? tr("app.reorder.noBrand");
  const weightLeft = (spool: CommonSpool, fraction: number | null): string =>
    spool.remainingWeight === null
      ? tr("app.tools.weightUnknown")
      : `${tr("app.reorder.left", { weight: formatWeight(spool.remainingWeight) })}${fraction === null ? "" : ` (${Math.round(fraction * 100)}%)`}`;

  async function copyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      status = tr("app.reorder.codeCopied", { code });
    } catch {
      status = tr("app.reorder.codeFailed");
    }
  }

  function downloadText(): void {
    download(
      reorderFilename(new Date()).replace(/csv$/, "txt"),
      formatReorderList(items),
      "text/plain;charset=utf-8",
    );
    status = tr("app.tools.reorderDownloaded", { count: items.length });
  }

  function downloadCsv(): void {
    // A byte-order mark makes Excel read the file as UTF-8, so accented names survive.
    download(reorderFilename(new Date()), `﻿${reorderCsv(groups)}`, "text/csv;charset=utf-8");
    status = tr("app.tools.reorderDownloaded", { count: items.length });
  }

  /** Moves the sheet to the end of `<body>`, so the print stylesheet can hide everything else. */
  function toBody(node: HTMLElement) {
    document.body.append(node);
    return () => node.remove();
  }

  let stopWaitingForPrint: (() => void) | null = null;
  onDestroy(() => stopWaitingForPrint?.());

  async function printList(): Promise<void> {
    printing = true;
    await tick();
    const finish = () => {
      stopWaitingForPrint = null;
      printing = false;
    };
    const cancel = () => removeEventListener("afterprint", finish);
    stopWaitingForPrint = cancel;
    addEventListener("afterprint", finish, { once: true });
    try {
      window.print();
    } catch {
      cancel();
      finish();
      status = tr("app.reorder.printFailed");
    }
  }
</script>

{#snippet shop(link: BuyLink, text: string, label: string)}
  <span class="shop">
    <a href={shopUrl(link)} target="_blank" rel="noopener noreferrer sponsored" aria-label={label}>
      {text}
    </a>
    {#if link.couponCode}
      <span class="coupon">
        {tr("app.reorder.coupon")}
        <button
          type="button"
          class="code"
          aria-label={tr("app.reorder.copyCode", { code: link.couponCode })}
          onclick={() => void copyCode(link.couponCode!)}
        >
          {link.couponCode}
        </button>
        {#if link.couponOffer}({link.couponOffer}){/if}
      </span>
    {/if}
  </span>
{/snippet}

<section class="tool-card reorder" aria-labelledby="reorder-title">
  <div class="tool-heading">
    <h2 class="section-heading" id="reorder-title">{tr("app.tools.runningLow")}</h2>
    <span class="count-pill" class:urgent={items.length > 0}>{items.length}</span>
  </div>
  <p class="tool-description">{tr("app.tools.lowHint")}</p>
  {#if items.length}
    <p class="disclosure">{tr("app.reorder.privacy")}</p>
    {#each disclosures as disclosure (disclosure)}
      <p class="disclosure">{disclosure}</p>
    {/each}
    {#each visible as group (group.brand)}
      <section class="brand-group" aria-label={brandName(group.brand)}>
        <div class="brand-heading">
          <h3>{brandName(group.brand)} ({group.items.length})</h3>
          {#each group.links as link (link.programId)}
            {@render shop(
              link,
              tr("app.reorder.searchBrand", { shop: link.shop }),
              tr("app.reorder.searchBrandLabel", {
                shop: link.shop,
                brand: brandName(group.brand),
              }),
            )}
          {/each}
        </div>
        <ul class="low-list">
          {#each group.shown as { spool, fraction } (spoolKey(spool))}
            <li>
              <span>
                <a href={spoolHash(spoolKey(spool))}>{itemLabel(spool)}</a>
                <small>
                  {SOURCE_LABELS[spool.source]}{#if spool.location}· {spool.location}{/if}
                </small>
                <span class="shops">
                  {#each spoolBuyLinks(spool) as link (link.programId)}
                    {@render shop(
                      link,
                      tr("app.reorder.buy", { shop: link.shop }),
                      tr("app.reorder.buyLabel", { shop: link.shop, name: itemLabel(spool) }),
                    )}
                  {/each}
                </span>
              </span>
              <strong>{weightLeft(spool, fraction)}</strong>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
    {#if items.length > PREVIEW_COUNT}
      <div class="low-more-row">
        <p class="more-note">
          {tr("app.tools.showingLow", {
            shown: showAll ? items.length : PREVIEW_COUNT,
            total: items.length,
          })}
        </p>
        <ButtonRoot class="text-action" onclick={() => (showAll = !showAll)}>
          {showAll ? tr("app.tools.showFewer") : tr("app.pager.all", { total: items.length })}
        </ButtonRoot>
      </div>
    {/if}
    <div class="button-row actions">
      <ButtonRoot class="button secondary" onclick={downloadText}>
        {tr("app.tools.downloadReorder")}
      </ButtonRoot>
      <ButtonRoot class="button secondary" onclick={downloadCsv}>
        {tr("app.reorder.csv")}
      </ButtonRoot>
      <ButtonRoot class="button secondary" onclick={() => void printList()}>
        {tr("app.reorder.print")}
      </ButtonRoot>
    </div>
    <p class="status" role="status" aria-live="polite">{status}</p>
  {:else}
    <div class="tool-empty-note">{tr("app.tools.noLow")}</div>
  {/if}
</section>

{#if printing}
  <section class="reorder-sheet" aria-label={tr("app.reorder.sheet")} {@attach toBody}>
    <h1>{tr("app.reorder.sheetTitle")}</h1>
    <p>
      {tr("app.reorder.sheetSummary", {
        count: items.length,
        date: new Date().toLocaleDateString(),
      })}
    </p>
    {#each groups as group (group.brand)}
      <h2>{brandName(group.brand)} ({group.items.length})</h2>
      <ul>
        {#each group.items as { spool, fraction } (spoolKey(spool))}
          <li>
            ☐ {itemLabel(spool)}: {weightLeft(spool, fraction)}{#if spool.location}
              · {spool.location}
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </section>
{/if}

<style>
  .tool-card {
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  .tool-card:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .tool-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .tool-description {
    min-height: 42px;
    margin: 10px 0 16px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.55;
  }
  .count-pill {
    display: inline-flex;
    min-height: 26px;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 0 10px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .count-pill.urgent {
    border-color: color-mix(in oklab, var(--primary) 30%, transparent);
    background: var(--orange-soft);
    color: var(--orange-dark);
  }
  .disclosure,
  .more-note,
  small,
  .coupon {
    color: var(--muted);
    font-size: 12px;
  }
  .disclosure {
    margin: 0 0 6px;
    line-height: 1.45;
  }
  .brand-group {
    margin-block-start: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 10px 12px 4px;
  }
  .brand-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px 12px;
    padding-block-end: 6px;
  }
  h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .code:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .low-list li > strong {
    white-space: nowrap;
  }
  .low-list {
    margin: 2px 0 0;
    padding: 0;
    list-style: none;
  }
  .low-list li {
    display: flex;
    min-height: 54px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-top: 1px solid var(--line);
    padding: 8px 6px;
    margin-inline: -6px;
    border-radius: var(--radius-sm);
    font-size: 13px;
    transition: background-color 140ms var(--ease-out);
  }
  .low-list li:hover {
    background: color-mix(in oklab, var(--paper) 80%, transparent);
  }
  .low-list li > span {
    display: grid;
    gap: 3px;
    min-width: 0;
  }
  .low-list li > strong {
    color: var(--ink);
    font-size: 12px;
    font-weight: 680;
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
  a {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a:hover {
    text-decoration-thickness: 2px;
  }
  .shops {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .shop {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    font-size: 12px;
  }
  .code {
    cursor: pointer;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: var(--paper);
    color: var(--ink);
    font-family: ui-monospace, monospace;
    padding: 2px 7px;
    min-block-size: 24px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .code:hover {
    border-color: var(--primary);
    background: var(--accent-soft);
  }
  .low-more-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-top: 10px;
  }
  .more-note {
    margin: 0;
  }
  .tool-empty-note {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 16px;
    color: var(--muted);
    font-size: 13px;
  }
  .actions {
    margin-top: 14px;
  }
  .status {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 12px;
  }
  :global(.reorder-sheet) {
    display: none;
  }
  @media (max-width: 440px) {
    .tool-card {
      padding: 16px;
    }
    .brand-group {
      padding-inline: 10px;
    }
    .low-list li {
      align-items: flex-start;
      flex-direction: column;
      gap: 5px;
    }
    .low-list li > strong {
      text-align: start;
    }
  }

  @media print {
    :global(body:has(> .reorder-sheet) > :not(.reorder-sheet)) {
      display: none !important;
    }
    :global(body:has(> .reorder-sheet)) {
      background: #fff;
      color: #000;
    }
    :global(.reorder-sheet) {
      display: block;
      padding: 0;
    }
    .reorder-sheet ul {
      list-style: none;
      padding: 0;
    }
  }
</style>
