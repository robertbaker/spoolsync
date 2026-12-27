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
    gap: 12px;
    max-width: 34rem;
    width: 100%;
    margin: 18px auto 0;
    padding: 22px 26px 26px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    background:
      radial-gradient(
        18rem 10rem at 50% 0%,
        color-mix(in oklab, var(--primary) 7%, transparent),
        transparent 72%
      ),
      var(--paper);
    box-shadow: var(--shadow-md);
    text-align: center;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 180ms var(--ease-out);
  }
  .card:active {
    cursor: grabbing;
    box-shadow: var(--shadow-lg);
  }
  .card-top {
    display: flex;
    justify-content: space-between;
    width: 100%;
    gap: 8px;
  }
  .card-pill {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    font-size: 11.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .swipe-stamp {
    position: absolute;
    top: 52px;
    padding: 5px 12px;
    border: 2px solid currentColor;
    border-radius: var(--radius-sm);
    font-size: 12px;
    font-weight: 760;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    pointer-events: none;
    background: color-mix(in oklab, var(--paper) 92%, transparent);
    backdrop-filter: blur(6px);
    box-shadow: var(--shadow-sm);
  }
  .swipe-stamp--placed {
    right: 18px;
    color: var(--success);
  }
  .swipe-stamp--missing {
    left: 18px;
    color: var(--danger);
  }
  .move-from {
    margin: 0;
    padding: 4px 11px;
    border: 1px solid color-mix(in oklab, var(--primary) 26%, transparent);
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: 12px;
    font-weight: 650;
  }
  .card-fill {
    width: 100%;
    max-width: 15rem;
    height: 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    overflow: hidden;
  }
  .card-fill-bar {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--primary);
    transition: width 220ms var(--ease-out);
  }
  .card-notes {
    max-width: 24rem;
    overflow-wrap: anywhere;
  }
  .mini-shelf {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
    max-width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    box-shadow: inset 0 1px 2px color-mix(in oklab, var(--ink) 5%, transparent);
  }
  .mini-slot {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 0 5px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .mini-slot[data-occupied="true"] {
    border-color: var(--line-strong);
    color: var(--ink);
  }
  .mini-slot[data-target="true"] {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--primary-foreground);
    font-weight: 760;
    scale: 1.1;
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-sm);
  }
  .card[data-swipe="placed"] {
    border-color: var(--success);
    box-shadow:
      0 0 0 3px color-mix(in oklab, var(--success) 18%, transparent),
      var(--shadow-md);
  }
  .card[data-swipe="missing"] {
    border-color: var(--danger);
    box-shadow:
      0 0 0 3px color-mix(in oklab, var(--danger) 18%, transparent),
      var(--shadow-md);
  }
  .card h2 {
    margin: 0;
    font-size: 21px;
    font-weight: 740;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .card .swatch {
    width: 96px;
    height: 96px;
    box-shadow:
      inset 0 2px 6px color-mix(in oklab, var(--ink) 16%, transparent),
      0 0 0 4px var(--surface-subtle),
      var(--shadow-sm);
  }
  .target {
    margin: 0;
    font-size: 24px;
    font-weight: 780;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
    color: var(--accent-text);
  }
  .card .meta {
    margin: 0;
  }
  .meta {
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .swatch {
    flex: none;
    width: 18px;
    height: 18px;
    border: 1px solid color-mix(in oklab, var(--ink) 24%, transparent);
    border-radius: 50%;
  }
  @media (max-width: 40rem) {
    .card {
      gap: 9px;
      margin-top: 10px;
      padding: 16px 18px 18px;
    }
    .card .swatch {
      width: 74px;
      height: 74px;
    }
  }
</style>
