<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import { spoolKey } from "@spoolsync/core/workflow";
  import { formatWeight, type WeightUnit } from "@spoolsync/web-shared/features/units/units";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import type { SortKey } from "../settings/preferences";
  import {
    COLUMN_SORT,
    columnLabel,
    linkedSummary,
    swatchBackground,
    type TableSort,
  } from "./inventory-table";
  import type { TableColumn } from "./table-columns";
  import { WINDOW_STEP, type WindowedRows } from "./table-window";

  /** The spool table: sortable columns, grouped rows, and a "show more" footer for long lists. */
  let {
    columns,
    windowed,
    count,
    sort,
    unit,
    isLow,
    watchedKeys,
    tableStatus,
    tableRegion = $bindable(),
    onSort,
    onOpen,
    onRowClick,
    onWatch,
    onShowMore,
  }: {
    columns: readonly TableColumn[];
    windowed: WindowedRows<CommonSpool>;
    count: number;
    sort: TableSort;
    unit: WeightUnit;
    isLow: (spool: CommonSpool) => boolean;
    watchedKeys: ReadonlySet<string>;
    tableStatus: string;
    tableRegion?: HTMLElement;
    onSort: (key: SortKey, label: string) => void;
    onOpen: (key: string, event: MouseEvent) => void;
    onRowClick: (key: string, event: MouseEvent) => void;
    onWatch: (key: string) => void;
    onShowMore: (all: boolean) => void | Promise<void>;
  } = $props();

  function ariaSort(key: SortKey | undefined): "ascending" | "descending" | "none" | undefined {
    if (!key) return undefined;
    if (sort?.key !== key) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
  }

  const spoolLabel = (spool: CommonSpool): string => spool.name || tr("app.inv.unlabelled");
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="spool-table"
  tabindex="0"
  role="region"
  aria-label={`${tr("app.inv.spools")} (${count})`}
  bind:this={tableRegion}
>
  <table>
    <thead>
      <tr>
        {#each columns as column (column)}
          {@const key = COLUMN_SORT[column]}
          <th scope="col" class={`col-${column}`} aria-sort={ariaSort(key)}>
            {#if key}
              <ButtonRoot class="sort-button" onclick={() => onSort(key, columnLabel(column))}>
                {columnLabel(column)}
                <span aria-hidden="true">
                  {sort?.key === key ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}
                </span>
              </ButtonRoot>
            {:else}
              {columnLabel(column)}
            {/if}
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each windowed.sections as section, sectionIndex (sectionIndex)}
        {#if section.label}
          <tr class="group-row">
            <th scope="colgroup" colspan={columns.length}>
              {section.label} <span>({section.total})</span>
            </th>
          </tr>
        {/if}
        {#each section.spools as spool}
          {@const key = spoolKey(spool)}
          {@const low = isLow(spool)}
          {@const watched = watchedKeys.has(key)}
          <tr class:archived={spool.archived} onclick={(event) => onRowClick(key, event)}>
            {#each columns as column (column)}
              {#if column === "name"}
                <td class="col-name">
                  <div class="spool-name">
                    {#if !columns.includes("color")}
                      <span
                        class="swatch"
                        style:background={swatchBackground(spool.colors)}
                        aria-hidden="true"
                      ></span>
                    {/if}
                    <div class="spool-body">
                      <div>
                        <a href={`#/review?spool=${encodeURIComponent(key)}`}>
                          {spoolLabel(spool)}
                        </a>
                        {#if spool.archived}<small>{tr("app.inv.archived")}</small>{/if}
                        {#if !columns.includes("vendor")}
                          <small>{spool.vendor || tr("app.inv.unknownBrand")}</small>
                        {:else}
                          <small class="narrow-only">
                            {[
                              spool.vendor || tr("app.inv.unknownBrand"),
                              columns.includes("material") ? spool.material : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        {/if}
                      </div>
                      <div class="row-actions">
                        <ButtonRoot
                          class="details-button"
                          data-open-spool={key}
                          aria-haspopup="dialog"
                          aria-label={tr("app.inv.detailsFor", {
                            spool: spoolLabel(spool),
                            service: SOURCE_LABELS[spool.source],
                            id: spool.sourceId,
                          })}
                          onclick={(event) => onOpen(key, event)}
                        >
                          {tr("app.inv.details")}
                        </ButtonRoot>
                        <ButtonRoot
                          class="details-button"
                          aria-pressed={watched}
                          aria-label={tr("app.ins.watchLabel", { spool: spoolLabel(spool) })}
                          onclick={() => onWatch(key)}
                        >
                          {watched ? tr("app.ins.watching") : tr("app.ins.watch")}
                        </ButtonRoot>
                      </div>
                    </div>
                  </div>
                </td>
              {:else if column === "source"}
                <td class="col-source">{SOURCE_LABELS[spool.source]}</td>
              {:else if column === "id"}
                <td class="mono col-id" title={spool.sourceId}>{spool.sourceId}</td>
              {:else if column === "vendor"}
                <td class="col-vendor">{spool.vendor || "—"}</td>
              {:else if column === "material"}
                <td class="col-material">{spool.material || "—"}</td>
              {:else if column === "color"}
                <td>
                  {#if spool.colors.length}
                    <span
                      class="swatches"
                      title={spool.colors.map((color) => `#${color}`).join(", ")}
                    >
                      {#each spool.colors.slice(0, 4) as color, index (index)}
                        <span class="dot" style:background={`#${color}`}></span>
                      {/each}
                      <span class="sr-only">
                        {spool.colors.map((color) => `#${color}`).join(", ")}
                      </span>
                    </span>
                  {:else}
                    —
                  {/if}
                </td>
              {:else if column === "remaining"}
                <td class="remaining-cell col-remaining">
                  {formatWeight(spool.remainingWeight, unit)}
                  {#if spool.initialWeight !== null}
                    <small>
                      {tr("app.inv.of", { weight: formatWeight(spool.initialWeight, unit) })}
                    </small>
                  {/if}
                  {#if low}<span class="low-pill">{tr("app.inv.low")}</span>{/if}
                </td>
              {:else if column === "location"}
                <td class="col-location">{spool.location || "—"}</td>
              {:else}
                <td class="linked col-linked">{linkedSummary(spool)}</td>
              {/if}
            {/each}
          </tr>
        {/each}
      {/each}
    </tbody>
  </table>
</div>
<footer class="spool-window">
  <span>{tr("table.window.status", { shown: windowed.shown, total: windowed.total })}</span>
  {#if windowed.shown < windowed.total}
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={() => onShowMore(false)}>
        {tr("table.window.more", { count: Math.min(WINDOW_STEP, windowed.total - windowed.shown) })}
      </ButtonRoot>
      <ButtonRoot class="button secondary" onclick={() => onShowMore(true)}>
        {tr("table.window.all")}
      </ButtonRoot>
    </div>
  {/if}
</footer>
<p class="sr-only" role="status" aria-live="polite">{tableStatus}</p>

<style>
  .spool-table {
    position: relative;
    min-inline-size: 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    max-inline-size: 100%;
    scrollbar-gutter: stable;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background:
      linear-gradient(to right, var(--paper) 30%, transparent) left / 24px 100% no-repeat local,
      linear-gradient(to left, var(--paper) 30%, transparent) right / 24px 100% no-repeat local,
      radial-gradient(farthest-side at 0 50%, rgb(0 0 0 / 0.16), transparent) left / 10px 100%
        no-repeat scroll,
      radial-gradient(farthest-side at 100% 50%, rgb(0 0 0 / 0.16), transparent) right / 10px 100%
        no-repeat scroll;
  }
  .spool-table:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    border-radius: var(--radius-md);
  }
  .spool-table table {
    width: 100%;
    border-collapse: collapse;
    text-align: start;
  }
  th,
  td {
    padding: 11px 10px;
    border-block-end: 1px solid var(--line);
    text-align: start;
    overflow-wrap: break-word;
    hyphens: manual;
    font-size: 14px;
    vertical-align: middle;
  }
  th:first-child,
  td:first-child {
    padding-inline-start: 14px;
  }
  th:last-child,
  td:last-child {
    padding-inline-end: 14px;
  }
  th {
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  thead th {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--surface-subtle);
    border-block-end: 1px solid var(--line);
  }
  th.col-name {
    min-inline-size: 11rem;
  }
  tbody tr:not(.group-row) {
    cursor: pointer;
  }
  tbody tr {
    transition: background-color 140ms var(--ease-out);
  }
  tbody tr:hover {
    background: color-mix(in oklab, var(--secondary) 55%, var(--paper));
  }
  tbody tr:not(.group-row):focus-within {
    background: color-mix(in oklab, var(--accent-soft) 55%, var(--paper));
  }
  tbody tr:last-child td {
    border-block-end: 0;
  }
  .narrow-only {
    display: none !important;
  }
  .spool-body {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
  }
  .row-actions {
    display: flex;
    gap: 6px;
  }
  :global(.details-button[aria-pressed="true"]) {
    border-color: var(--primary);
    background: var(--accent-soft);
    color: var(--accent-text);
  }
  tr.archived td {
    color: var(--muted);
  }
  .group-row th {
    padding-block: 8px;
    background: var(--secondary);
    color: var(--ink);
    font-size: 13px;
    font-weight: 700;
  }
  .group-row span {
    color: var(--muted);
    font-weight: 500;
  }
  :global(.sort-button) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 6px;
    margin-inline-start: -6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition:
      background-color 0.12s ease,
      color 0.12s ease,
      scale 140ms ease-out;
  }
  :global(.sort-button:hover) {
    color: var(--ink);
    background: color-mix(in oklab, var(--ink) 6%, transparent);
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.sort-button:active),
    :global(.details-button:active) {
      scale: 0.97;
    }
  }
  :global(.sort-button:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  th[aria-sort="ascending"],
  th[aria-sort="descending"] {
    color: var(--ink);
  }
  :global(.sort-button span) {
    font-size: 10px;
    opacity: 0.55;
  }
  th[aria-sort="ascending"] :global(.sort-button span),
  th[aria-sort="descending"] :global(.sort-button span) {
    opacity: 1;
    color: var(--accent-text);
  }
  .spool-name {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .swatch {
    flex: none;
    width: 34px;
    height: 34px;
    border: 2px solid var(--paper);
    border-radius: 50%;
    background: var(--canvas);
    box-shadow:
      0 0 0 1px color-mix(in oklab, var(--ink) 20%, transparent),
      var(--shadow-xs);
  }
  .spool-name a {
    font-weight: 690;
    letter-spacing: -0.01em;
    text-decoration: none;
  }
  .spool-name a:hover {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .spool-name small,
  .remaining-cell small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  :global(.details-button) {
    display: inline-flex;
    padding: 3px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  :global(.details-button:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
  }
  .mono {
    font-family: ui-monospace, monospace;
    font-size: 12px;
    max-inline-size: 7rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .swatches {
    display: inline-flex;
    gap: 5px;
    align-items: center;
  }
  .dot {
    inline-size: 18px;
    block-size: 18px;
    border: 1.5px solid var(--paper);
    border-radius: 50%;
    box-shadow: 0 0 0 1px color-mix(in oklab, var(--ink) 22%, transparent);
  }
  .linked {
    font-size: 12.5px;
    color: var(--muted);
  }
  .remaining-cell {
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .low-pill {
    display: inline-flex;
    align-items: center;
    margin-block-start: 4px;
    padding: 1px 8px;
    border: 1px solid color-mix(in oklab, var(--warning) 30%, transparent);
    border-radius: 999px;
    background: color-mix(in oklab, var(--warning) 12%, var(--paper));
    color: var(--warning);
    font-size: 11px;
    font-weight: 680;
    letter-spacing: 0.01em;
  }
  .spool-window {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 10px 4px 4px;
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .spool-window .button-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  @media (max-width: 540px) {
    .swatch {
      width: 28px;
      height: 28px;
    }
    th,
    td {
      padding: 9px 6px;
      font-size: 14px;
    }
    th.col-name {
      min-inline-size: 9.5rem;
    }
    /* Phones show name, colour and remaining weight; the other columns return at wider widths and the vendor/material move under the name. */
    :is(th, td):is(.col-source, .col-id, .col-vendor, .col-material, .col-location, .col-linked) {
      display: none;
    }
    .narrow-only {
      display: block !important;
    }
    .mono {
      max-inline-size: 5.5rem;
    }
    :global(.details-button) {
      min-block-size: 30px;
      align-items: center;
      padding-inline: 10px;
    }
    .spool-window {
      flex-direction: column;
      align-items: stretch;
      text-align: center;
    }
    .spool-window .button-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
