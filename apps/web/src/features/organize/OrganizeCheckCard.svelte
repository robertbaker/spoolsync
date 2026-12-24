<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { spoolName } from "@spoolsync/core/core/spool-name";
  import {
    estimatedFilamentMeters,
    isOrganizeMove,
    spoolFillPercent,
    type OrganizeCard,
    type OrganizeStatus,
    type ShelfLocator,
  } from "@spoolsync/core/workflow";

  import { tr } from "../../i18n";
  import { diagonalSwatch } from "../inventory/inventory-table";

  /** The swipeable card for one spool: drag right for "in place", left for "not available". */
  let {
    card,
    total,
    locator,
    onDecide,
  }: {
    card: OrganizeCard;
    total: number;
    locator: ShelfLocator | null;
    onDecide: (card: OrganizeCard, status: OrganizeStatus) => void;
  } = $props();

  const SWIPE_DISTANCE = 90;

  let dragFrom: number | null = null;
  let drag = $state(0);

  const meters = $derived(estimatedFilamentMeters(card.spool));
  const fillPct = $derived(spoolFillPercent(card.spool));
  const title = $derived(spoolName(card.spool) || tr("app.org.unnamed"));

  function startDrag(event: PointerEvent): void {
    dragFrom = event.clientX;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent): void {
    if (dragFrom !== null) drag = event.clientX - dragFrom;
  }

  function endDrag(cancelled = false): void {
    const distance = drag;
    dragFrom = null;
    drag = 0;
    if (cancelled || Math.abs(distance) < SWIPE_DISTANCE) return;
    onDecide(card, distance > 0 ? "placed" : "missing");
  }
</script>

<article
  class="card"
  aria-label={tr("app.org.toCheck")}
  style:translate={`${drag}px 0`}
  style:rotate={`${drag / 40}deg`}
  data-swipe={drag >= SWIPE_DISTANCE ? "placed" : drag <= -SWIPE_DISTANCE ? "missing" : undefined}
  onpointerdown={startDrag}
  onpointermove={moveDrag}
  onpointerup={() => endDrag()}
  onpointercancel={() => endDrag(true)}
>
  <div class="card-top">
    <span class="card-pill">{tr("app.org.cardProgress", { current: 1, total })}</span>
    <span class="card-pill">{SOURCE_LABELS[card.spool.source]}</span>
  </div>
  {#if drag >= SWIPE_DISTANCE / 2}
    <span class="swipe-stamp swipe-stamp--placed" aria-hidden="true">{tr("app.org.inPlace")}</span>
  {:else if drag <= -SWIPE_DISTANCE / 2}
    <span class="swipe-stamp swipe-stamp--missing" aria-hidden="true">
      {tr("app.org.notAvailable")}
    </span>
  {/if}
  {#if isOrganizeMove(card)}
    <p class="move-from">
      {tr("app.org.moveFrom", { location: card.spool.location?.trim() || tr("app.org.none") })}
    </p>
  {/if}
  <p class="target">{card.target || tr("app.org.noLocationSet")}</p>
  {#if locator}
    <div
      class="mini-shelf"
      role="img"
      aria-label={tr("app.org.miniMapLabel", { unit: locator.unit })}
    >
      {#each locator.slots as slot (slot.slot)}
        <span
          class="mini-slot"
          data-target={slot.slot === locator.targetSlot ? "true" : undefined}
          data-occupied={slot.cards.length > 0 ? "true" : undefined}
        >
          {slot.slot}
        </span>
      {/each}
    </div>
  {/if}
  <span
    class="swatch"
    aria-hidden="true"
    style:background={diagonalSwatch(card.spool.colors)}
  ></span>
  <h2>{title}</h2>
  <p class="meta">
    #{card.spool.sourceId}{#if card.spool.diameter}{" · "}{card.spool.diameter} mm{/if}{#if
      card.spool.remainingWeight !== null
    }
      {" · "}{tr("app.org.left", { grams: Math.round(card.spool.remainingWeight) })}
    {/if}{#if meters !== null}{" · "}{tr("app.org.metersLeft", { meters })}{/if}
  </p>
  {#if fillPct !== null}
    <div class="card-fill" aria-hidden="true">
      <span class="card-fill-bar" style={`width: ${fillPct}%;`}></span>
    </div>
  {/if}
  {#if card.spool.comment}
    <p class="meta card-notes">{card.spool.comment}</p>
  {/if}
</article>

<style>
  .card {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 10px;
    max-width: 34rem;
    width: 100%;
    margin: 16px auto 0;
    padding: 20px 24px 24px;
    border: 2px solid var(--line-strong);
    border-radius: 18px;
    corner-shape: squircle;
    background: var(--paper);
    text-align: center;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
  }
  .card-top {
    display: flex;
    justify-content: space-between;
    width: 100%;
    gap: 8px;
  }
  .card-pill {
    padding: 2px 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 11px;
    color: var(--muted);
  }
  .swipe-stamp {
    position: absolute;
    top: 46px;
    padding: 4px 10px;
    border: 2px solid currentColor;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    pointer-events: none;
    background: var(--paper);
  }
  .swipe-stamp--placed {
    right: 16px;
    color: var(--success);
  }
  .swipe-stamp--missing {
    left: 16px;
    color: var(--danger);
  }
  .move-from {
    margin: 0;
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: 12px;
    font-weight: 600;
  }
  .card-fill {
    width: 100%;
    max-width: 14rem;
    height: 6px;
    border-radius: 999px;
    background: var(--secondary);
    overflow: hidden;
  }
  .card-fill-bar {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--primary);
  }
  .card-notes {
    max-width: 24rem;
    overflow-wrap: anywhere;
  }
  .mini-shelf {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    max-width: 100%;
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--secondary);
  }
  .mini-slot {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: 5px;
    font-size: 11px;
    color: var(--muted);
    background: var(--paper);
  }
  .mini-slot[data-occupied="true"] {
    border-color: var(--line-strong);
    color: var(--ink);
  }
  .mini-slot[data-target="true"] {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--primary-foreground);
    font-weight: 700;
    scale: 1.08;
  }
  .card[data-swipe="placed"] {
    border-color: var(--success);
  }
  .card[data-swipe="missing"] {
    border-color: var(--danger);
  }
  .card h2 {
    margin: 0;
    font-size: 20px;
    overflow-wrap: anywhere;
  }
  .card .swatch {
    width: 96px;
    height: 96px;
  }
  .target {
    margin: 0;
    font-size: 22px;
    font-weight: 760;
    color: var(--accent-text);
  }
  .card .meta {
    margin: 0;
  }
  .meta {
    color: var(--muted);
    font-size: 13px;
  }
  .swatch {
    flex: none;
    width: 18px;
    height: 18px;
    border: 1px solid color-mix(in oklab, var(--ink) 28%, transparent);
    border-radius: 50%;
  }
  @media (max-width: 40rem) {
    .card {
      gap: 8px;
      margin-top: 8px;
      padding: 14px 16px 16px;
    }
    .card .swatch {
      width: 72px;
      height: 72px;
    }
  }
</style>
