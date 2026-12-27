<script lang="ts">
  import { pairKey } from "@spoolsync/core/core/match";
  import {
    SOURCE_LABELS,
    allSpools,
    type CommonSpool,
    type ComparableField,
    type LoadResult,
  } from "@spoolsync/core/core/model";
  import { spoolName } from "@spoolsync/core/core/spool-name";
  import {
    currentVisits,
    detailRows,
    findDuplicateSpools,
    findSpoolDetail,
    isOrganizeMove,
    linkedIds,
    markDifferent,
    organizeCards,
    recordTitle,
    spoolHistory,
    spoolKey,
    type Candidate,
    type DetailRow,
    type WeightChange,
  } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { weighInTarget } from "@spoolsync/core/workflow";
  import {
    formatMoney,
    formatWeight,
    type WeightUnit,
  } from "@spoolsync/web-shared/features/units/units";
  import { onDestroy, tick, type Snippet } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { fieldLabel, tr, trDate } from "../../i18n";
  import { readVisits } from "../insights/since-visit";
  import { readWatchlist, toggleWatched } from "../insights/snapshot-storage";
  import { readStockHistory } from "../insights/stock-history-storage";
  import { organizeStore } from "../organize/organize-store";
  import { loadMatchDecisions, saveMatchDecisions } from "../review/match-decision-storage";
  import { announceChange } from "../sources/load-state";
  import { readLabelOptions } from "../workshop/label-options";
  import LabelCard from "../workshop/LabelCard.svelte";
  import { buildLabel, labelPreset } from "../workshop/labels";
  import WeighInPanel from "../workshop/WeighInPanel.svelte";

  let {
    inventories,
    session = null,
    openKey,
    unit,
    recordFixes,
    onClose,
  }: {
    inventories: readonly LoadResult[];
    session?: SyncSession | null;
    /** The spool to show; `null` keeps the drawer closed. */
    openKey: string | null;
    unit: WeightUnit;
    recordFixes: Snippet<[CommonSpool]>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let title = $state<HTMLElement>();
  let watchRevision = $state(0);
  let decisionRevision = $state(0);
  let candidateStatus = $state("");
  let printing = $state(false);
  let labelStatus = $state("");
  let weighInOpen = $state(false);
  $effect(() => {
    void openKey;
    weighInOpen = false;
  });
  const watched = $derived.by(() => {
    void watchRevision;
    return detail ? readWatchlist().includes(detail.key) : false;
  });

  function toggleWatch(): void {
    if (!detail) return;
    toggleWatched(detail.key);
    watchRevision++;
  }

  function markCandidateDifferent(candidate: Candidate): void {
    const [a, b] = candidate.pair;
    saveMatchDecisions(markDifferent(loadMatchDecisions(), a, b));
    decisionRevision++;
    candidateStatus = tr("sync.queue.different");
    announceChange();
    title?.focus();
  }

  const reasonText = (reason: Candidate["reason"]): string => tr(`app.drawer.reason.${reason}`);

  const detail = $derived.by(() => {
    void decisionRevision;
    if (!openKey) return null;
    const decisions = loadMatchDecisions();
    const rejected = new Set(decisions.rejected);
    const duplicates = findDuplicateSpools(inventories, {
      isDifferent: (a, b) => rejected.has(pairKey(spoolKey(a), spoolKey(b))),
    });
    return findSpoolDetail(allSpools(inventories), openKey, decisions, duplicates);
  });
  const rows = $derived(detail ? detailRows(detail.columns) : []);
  const stockHistory = $derived.by(() => {
    void openKey;
    return readStockHistory();
  });
  const changesByKey = $derived.by(() => {
    void openKey;
    const loadedAt = new Map(
      inventories.map((inventory) => [inventory.source, inventory.loadedAt]),
    );
    const visits = currentVisits(readVisits(), [], loadedAt);
    const map = new Map<string, WeightChange>();
    for (const visit of visits) {
      for (const change of [...visit.gains, ...visit.drops]) {
        map.set(`${visit.source}:${change.id}`, change);
      }
    }
    return map;
  });
  const heading = $derived(detail ? spoolName(detail.spool) || detail.spool.sourceId : "");
  const weighIn = $derived.by(() => {
    void decisionRevision;
    void inventories;
    if (!detail || !session) return null;
    const target = weighInTarget(session, detail.key);
    return target ? { session, target } : null;
  });
  const sheetLabel = $derived(printing && detail ? buildLabel(detail.spool) : null);
  const organizeCard = $derived.by(() => {
    void openKey;
    if (!detail) return null;
    const state = organizeStore.load();
    if (!state) return null;
    const card = organizeCards([detail.spool], state)[0];
    if (!card || (card.status === "pending" && !isOrganizeMove(card))) return null;
    return card;
  });

  /** Moves the sheet to the end of `<body>`, so the print stylesheet can hide everything else. */
  function toBody(node: HTMLElement) {
    document.body.append(node);
    return () => node.remove();
  }

  let stopAfterPrint: (() => void) | null = null;

  onDestroy(() => {
    stopAfterPrint?.();
  });

  async function printLabel(): Promise<void> {
    if (!detail) return;
    stopAfterPrint?.();
    labelStatus = "";
    printing = true;
    await tick();
    if (!detail) {
      printing = false;
      return;
    }
    const finish = () => {
      stopAfterPrint = null;
      printing = false;
    };
    addEventListener("afterprint", finish, { once: true });
    stopAfterPrint = () => removeEventListener("afterprint", finish);
    try {
      window.print();
    } catch {
      stopAfterPrint?.();
      finish();
      labelStatus = tr("app.ins.report.noPrint");
    }
  }

  $effect(() => {
    void openKey;
    labelStatus = "";
    candidateStatus = "";
  });

  $effect(() => {
    if (!dialog) return;
    if (detail && !dialog.open) {
      dialog.showModal();
      title?.focus();
    } else if (!detail && dialog.open) {
      // Closed by the screen, or the spool was unloaded while the drawer was open.
      dialog.close();
    }
  });

  function isEmpty(value: DetailRow["values"][number]): boolean {
    return value === null || value === "" || (Array.isArray(value) && value.length === 0);
  }

  function cellText(row: DetailRow, value: DetailRow["values"][number]): string {
    if (isEmpty(value)) return "—";
    switch (row.kind) {
      case "weight":
        return formatWeight(typeof value === "number" ? value : null, unit);
      case "money":
        return typeof value === "number" ? formatMoney(value) : String(value);
      case "flag":
        return value === true ? tr("app.common.yes") : tr("app.common.no");
      default:
        return String(value);
    }
  }

  function formatDate(iso: string): string {
    return trDate(iso) || iso;
  }

  let pressedBackdrop = false;

  function closeOnBackdrop(event: MouseEvent): void {
    // A text selection that starts inside the drawer and ends on the backdrop is not a dismissal.
    if (event.target === dialog && pressedBackdrop) dialog?.close();
  }

  const WEIGHT_LABELS = {
    initialWeight: "app.drawer.fullWeight",
    remainingWeight: "app.drawer.remaining",
    emptySpoolWeight: "app.drawer.emptySpool",
  } as const;

  /** Core names each row in English; weights get their own keys because the unit varies. */
  function rowLabel(row: DetailRow): string {
    if (row.id === "sourceId") return row.label;
    if (row.id in WEIGHT_LABELS) return tr(WEIGHT_LABELS[row.id as keyof typeof WEIGHT_LABELS]);
    return fieldLabel(row.id as ComparableField);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class="spool-drawer"
  aria-labelledby="spool-drawer-title"
  onclose={onClose}
  onpointerdown={(event) => {
    pressedBackdrop = event.target === dialog;
  }}
  onclick={closeOnBackdrop}
>
  {#if detail}
    <div class="drawer-body">
      <header class="drawer-header">
        <div>
          <h2 id="spool-drawer-title" tabindex="-1" bind:this={title}>{heading}</h2>
          <p>
            {detail.columns.length > 1
              ? tr("app.drawer.listedMany", {
                  count: detail.columns.length,
                  services: detail.columns.map((column) => SOURCE_LABELS[column.source]).join(", "),
                })
              : tr("app.drawer.listedOne", { service: SOURCE_LABELS[detail.spool.source] })}
            {detail.spool.archived ? ` ${tr("app.drawer.archived")}` : ""}
          </p>
        </div>
        <ButtonRoot
          class="button secondary"
          aria-label={tr("app.drawer.closeLabel")}
          onclick={() => dialog?.close()}
        >
          {tr("app.common.close")}
        </ButtonRoot>
      </header>

      <div class="button-row">
        <a class="button outline" href={`#/review?spool=${encodeURIComponent(detail.key)}`}>
          {tr("app.drawer.review")}
        </a>
        <ButtonRoot
          class="button outline"
          aria-pressed={watched}
          aria-label={tr("app.ins.watchLabel", { spool: heading })}
          onclick={toggleWatch}
        >
          {watched ? tr("app.ins.watching") : tr("app.ins.watch")}
        </ButtonRoot>
        <ButtonRoot
          class="button outline"
          aria-label={`${tr("app.labels.title")}: ${heading}`}
          onclick={() => void printLabel()}
        >
          {tr("app.labels.title")}
        </ButtonRoot>
        <a class="button outline" href={`#/workshop?spool=${encodeURIComponent(detail.key)}`}>
          {tr("app.nav.workshop")}
        </a>
      </div>
      {#if labelStatus}
        <p class="muted" role="status">{labelStatus}</p>
      {/if}
      {#if organizeCard}
        <p class="organize-status">
          <span>
            {tr("app.nav.organize")}:
            <strong>{organizeCard.target || tr("app.org.noLocation")}</strong>{#if
              organizeCard.status !== "pending"
            }
              · {tr(organizeCard.status === "placed" ? "app.org.inPlace" : "app.org.notAvailable")}
            {/if}
          </span>
          <a class="organize-link" href="#/organize">{tr("app.nav.organize")}</a>
        </p>
      {/if}

      {#key detail.key}
        {@render recordFixes(detail.spool)}
      {/key}

      {#if weighIn}
        <details class="drawer-weigh-in" bind:open={weighInOpen}>
          <summary>{tr("app.weigh.title")}</summary>
          {#if weighInOpen}
            {#key weighIn.target.key}
              <WeighInPanel session={weighIn.session} target={weighIn.target} />
            {/key}
          {/if}
        </details>
      {/if}

      <section aria-labelledby="drawer-fields-heading">
        <h3 id="drawer-fields-heading">{tr("drawer.fields")}</h3>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class="field-table"
          tabindex="0"
          role="region"
          aria-label={tr("app.drawer.fieldsRegion")}
        >
          <table>
            <caption class="sr-only">
              {tr("app.drawer.fieldsCaption")}
            </caption>
            <thead>
              <tr>
                <th scope="col">{tr("app.drawer.field")}</th>
                {#each detail.columns as column, index (index)}
                  <th scope="col">{SOURCE_LABELS[column.source]}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each rows as row (row.id)}
                <tr class:differs={row.differs}>
                  <th scope="row">
                    {rowLabel(row)}{#if row.differs}
                      <span class="differs-note">{tr("app.drawer.differs")}</span>
                    {/if}
                  </th>
                  {#each row.values as value, valueIndex (valueIndex)}
                    <td class:empty={isEmpty(value)}>
                      {#if row.kind === "colors" && Array.isArray(value) && value.length}
                        <span class="colors">
                          {#each value as color, colorIndex (colorIndex)}
                            <span class="color">
                              <span
                                class="dot"
                                style:background={`#${color}`}
                                aria-hidden="true"
                              ></span
                              >#{color}
                            </span>
                          {/each}
                        </span>
                      {:else}
                        {cellText(row, value)}
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="drawer-ids-heading">
        <h3 id="drawer-ids-heading">{tr("drawer.ids")}</h3>
        <ul class="cards">
          {#each detail.columns as column, index (index)}
            {@const ids = linkedIds(column)}
            <li>
              <p class="card-title">{recordTitle(column)}</p>
              {#if ids.length}
                <ul class="ids">
                  {#each ids as id, idIndex (idIndex)}
                    <li>{id.label}: <code>{id.value}</code></li>
                  {/each}
                </ul>
              {:else}
                <p class="muted">{tr("app.drawer.noIds")}</p>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section aria-labelledby="drawer-history-heading">
        <h3 id="drawer-history-heading">{tr("drawer.history")}</h3>
        <ul class="cards single">
          {#each detail.columns as column, index (index)}
            {@const history = spoolHistory(column, changesByKey, stockHistory)}
            <li>
              <p class="card-title">{recordTitle(column)}</p>
              {#if history.change}
                <p class="muted">
                  {tr("app.ins.changes.fromTo", {
                    change: `${history.change.delta < 0 ? tr("app.ins.changes.usedKind") : tr("app.ins.changes.gainedKind")} ${formatWeight(Math.abs(history.change.delta), unit)}`,
                    before: formatWeight(history.change.before, unit),
                    after: formatWeight(history.change.after, unit),
                  })}
                </p>
              {/if}
              {#if history.serviceTrail.length}
                <p class="muted">
                  {tr("app.drawer.trail", { service: SOURCE_LABELS[column.source] })}
                </p>
                <ul class="ids">
                  {#each history.serviceTrail as point, pointIndex (pointIndex)}
                    <li>
                      {tr("app.drawer.trailPoint", {
                        date: formatDate(point.at),
                        weight: formatWeight(point.totalGrams, unit),
                        count: point.spoolCount,
                      })}
                    </li>
                  {/each}
                </ul>
              {:else if !history.change}
                <p class="muted">{tr("app.drawer.noTrail")}</p>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section aria-labelledby="drawer-different-heading">
        <h3 id="drawer-different-heading">{tr("drawer.different")}</h3>
        {#if detail.candidates.length}
          <ul class="cards single">
            {#each detail.candidates as candidate, index (index)}
              <li class="candidate-item">
                <div>
                  <p class="card-title">{recordTitle(candidate.spool)}</p>
                  <p class="muted">
                    {[
                      reasonText(candidate.reason),
                      spoolName(candidate.spool),
                      ...candidate.because,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <ButtonRoot
                  class="button outline"
                  aria-label={`${tr("app.match.different")}: ${recordTitle(candidate.spool)}`}
                  onclick={() => markCandidateDifferent(candidate)}
                >
                  {tr("app.match.different")}
                </ButtonRoot>
              </li>
            {/each}
          </ul>
          <p class="muted">{tr("app.drawer.confirmInSync")}</p>
        {:else}
          <p class="muted">{tr("drawer.noOthers")}</p>
        {/if}
        {#if candidateStatus}
          <p class="muted" role="status">{candidateStatus}</p>
        {/if}
      </section>
    </div>
  {/if}
</dialog>

{#if printing && sheetLabel}
  <section
    class="workshop-label-sheet"
    aria-label={tr("app.labels.sheet")}
    data-labels="1"
    {@attach toBody}
  >
    <LabelCard label={sheetLabel} preset={labelPreset(readLabelOptions().preset)} />
  </section>
{/if}

<style>
  .spool-drawer {
    margin: 0 0 0 auto;
    padding: 0;
    inline-size: min(100%, 38rem);
    max-inline-size: 100%;
    block-size: 100dvh;
    max-block-size: none;
    overflow-x: clip;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
    border: 0;
    border-inline-start: 1px solid var(--line);
    background: var(--canvas);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }
  .spool-drawer[open] {
    opacity: 1;
  }
  @starting-style {
    .spool-drawer[open] {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .spool-drawer {
      transform: translateX(1.5rem);
    }
    .spool-drawer[open] {
      transform: translateX(0);
    }
    @starting-style {
      .spool-drawer[open] {
        transform: translateX(1.5rem);
      }
    }
  }
  .spool-drawer::backdrop {
    background: rgb(0 0 0 / 0);
    backdrop-filter: blur(6px);
    transition-property: background-color, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }
  .spool-drawer[open]::backdrop {
    background: rgb(0 0 0 / 0.34);
  }
  @starting-style {
    .spool-drawer[open]::backdrop {
      background: rgb(0 0 0 / 0);
    }
  }
  .drawer-body {
    --pad: 22px;
    display: grid;
    gap: 22px;
    padding: var(--pad);
  }
  .drawer-header {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin: calc(var(--pad) * -1) calc(var(--pad) * -1) 0;
    padding: calc(var(--pad) + env(safe-area-inset-top)) var(--pad) 12px;
    background: color-mix(in oklab, var(--canvas) 90%, transparent);
    backdrop-filter: blur(10px);
    border-block-end: 1px solid var(--line);
  }
  .drawer-header > div {
    min-inline-size: 0;
  }
  .drawer-header :global(.button) {
    flex: none;
    min-block-size: 40px;
    min-inline-size: 44px;
  }
  .drawer-header h2 {
    margin: 0;
    font-size: clamp(19px, 2vw, 23px);
    font-weight: 750;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  .drawer-header h2:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
    border-radius: 4px;
  }
  .drawer-header p {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 14px;
  }
  section {
    display: grid;
    gap: 10px;
  }
  h3 {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .drawer-weigh-in {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 12px 15px;
    box-shadow: var(--shadow-xs);
  }
  .drawer-weigh-in summary {
    cursor: pointer;
    font-size: 13px;
    font-weight: 700;
  }
  .drawer-weigh-in[open] summary {
    margin-block-end: 12px;
  }
  .drawer-weigh-in::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }
  .drawer-weigh-in:not([open])::details-content {
    block-size: 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    .drawer-weigh-in::details-content {
      transition: block-size, content-visibility, display;
      transition-duration: 0.24s;
      transition-timing-function: var(--ease-out, ease-out);
      transition-behavior: allow-discrete;
    }
  }
  .candidate-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .field-table {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .field-table:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  th,
  td {
    padding: 8px 12px;
    border-block-start: 1px solid var(--line);
    text-align: start;
    vertical-align: top;
    overflow-wrap: break-word;
  }
  thead th {
    border-block-start: 0;
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  tbody th {
    font-weight: 600;
    white-space: nowrap;
  }
  tr.differs {
    background: color-mix(in oklab, var(--warning) 10%, var(--paper));
  }
  .differs-note {
    margin-inline-start: 8px;
    color: var(--warning);
    font-size: 12px;
    font-weight: 600;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .color {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12.5px;
  }
  .dot {
    flex: none;
    inline-size: 14px;
    block-size: 14px;
    border: 1px solid color-mix(in oklab, var(--ink) 28%, transparent);
    border-radius: 50%;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .cards.single {
    grid-template-columns: 1fr;
  }
  .cards > li {
    padding: 13px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .card-title {
    margin: 0;
    font-weight: 650;
  }
  .ids {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
    color: var(--muted);
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .muted {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }
  .organize-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
    font-size: 13px;
    color: var(--muted);
  }
  .organize-status strong {
    color: var(--ink);
    font-weight: 600;
  }
  .organize-link {
    color: var(--accent-text);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .organize-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 2px;
  }
  code {
    font-size: 12.5px;
    overflow-wrap: anywhere;
    word-break: break-all;
    user-select: all;
  }
  .cards > li {
    min-inline-size: 0;
  }
  .muted {
    overflow-wrap: anywhere;
  }
  .button-row :global(.button) {
    min-block-size: 40px;
  }
  .empty {
    color: var(--muted);
    opacity: 0.6;
  }
  tbody th {
    position: sticky;
    inset-inline-start: 0;
    background: var(--paper);
  }
  tr.differs th {
    background: color-mix(in oklab, var(--warning) 10%, var(--paper));
  }
  @media (max-width: 540px) {
    .drawer-body {
      --pad: 16px;
      gap: 18px;
      padding-block-end: calc(var(--pad) + env(safe-area-inset-bottom));
    }
    .spool-drawer {
      inline-size: 100%;
      border-inline-start: 0;
    }
  }
  :global(body:has(.spool-drawer[open])) {
    overflow: hidden;
  }
  /* Narrow phones let field names wrap, so the values are not cut off. */
  @media (max-width: 400px) {
    th,
    td {
      padding-inline: 8px;
    }
    tbody th {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .differs-note {
      display: block;
      margin-inline-start: 0;
    }
  }
  .spool-drawer:focus-visible {
    outline: none;
  }
  .workshop-label-sheet {
    display: none;
  }
  @media print {
    :global(body:has(> .workshop-label-sheet) > :not(.workshop-label-sheet)) {
      display: none !important;
    }
    :global(body:has(> .workshop-label-sheet)) {
      background: #fff;
    }
    .workshop-label-sheet {
      display: flex;
      flex-wrap: wrap;
      align-content: flex-start;
      gap: 0;
      background: #fff;
    }
  }
</style>
