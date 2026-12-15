<script lang="ts">
  import { tr } from "../lib/i18n";
  import {
    SOURCE_LABELS,
    type LoadResult,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import {
    addStorage,
    applyStorageTemplate,
    arrangeOrganizeSpools,
    clearOrganizeDecision,
    clearOrganizePlan,
    decideOrganizeCard,
    decideOrganizeCards,
    defaultOrganizeState,
    duplicateStorage,
    emptyStorage,
    estimatedFilamentMeters,
    findOrganizeCards,
    formatOrganizeMoves,
    importTigertagRacks,
    isOrganizeMove,
    moveOrganizeSpool,
    moveStorageUnit,
    organizeShelves,
    removeStorage,
    removeStorageType,
    renameStorage,
    resetOrganizeDecisions,
    saveStorageType,
    organizeCards,
    organizeSummary,
    parseOrganizePlan,
    parseOrganizeState,
    parseShelfPosition,
    planOrganizeLocations,
    serializeOrganizePlan,
    serializeOrganizeState,
    spoolFillPercent,
    swapOrganizeSpools,
    toggleLockedSlot,
    type ArrangeConfig,
    type ArrangeGrouping,
    type ArrangeSortKey,
    type OrganizeCard,
    type OrganizeState,
    type OrganizeStatus,
    type StorageType,
  } from "@spoolsync/core/workflow";

  import { local, read, write } from "~/lib/browser/storage/access";
  import { download } from "~/scripts/sync/presentation";
  import type { SyncSession } from "~/scripts/sync/session";

  import { ORGANIZE_CHANGED } from "../lib/organize-events";
  import { tryLoadSampleInventories } from "../lib/sample-loader";

  let sampleStatus = $state("");

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }

  import { WRITABLE_API_SOURCES } from "../lib/server-connections";
  import { createWorkspaceApply } from "../lib/workspace-apply";
  import OrganizeShelfMap from "./OrganizeShelfMap.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  const KEY = "spoolsync:organize";
  const SWIPE_DISTANCE = 90;
  const VIEW_KEY = "spoolsync:organize-view";
  const VIEWS = [
    { id: "cards" },
    { id: "list" },
    { id: "grid" },
    { id: "shelves" },
  ] as const;
  type View = (typeof VIEWS)[number]["id"];
  const STATUS_FILTERS = ["all", "pending", "moves", "placed", "missing", "unplaced"] as const;
  type StatusFilter = (typeof STATUS_FILTERS)[number];

  let {
    inventories,
    session,
    onInventoryRefresh,
  }: {
    inventories: readonly LoadResult[];
    session: SyncSession | null;
    onInventoryRefresh: (appliedSession: SyncSession) => void;
  } = $props();

  function loadState(): OrganizeState {
    try {
      const saved = read(local, KEY);
      return saved ? parseOrganizeState(saved) : defaultOrganizeState();
    } catch {
      return defaultOrganizeState();
    }
  }

  let progress = $state.raw(loadState());
  let skipped = $state.raw<ReadonlySet<string>>(new Set());
  /** States before each change, newest last, for undo. */
  let history = $state.raw<OrganizeState[]>([]);
  let view = $state<View>(VIEWS.find(({ id }) => id === read(local, VIEW_KEY))?.id ?? "cards");
  let statusFilter = $state<StatusFilter>("all");
  let query = $state("");
  let message = $state("");
  let saved = $state(true);
  let dragFrom: number | null = null;
  let drag = $state(0);
  let editingCardLocation = $state(false);
  let cardLocationDraft = $state("");
  let focusedKey = $state<string | null>(null);

  const cards = $derived(organizeCards(inventories.flatMap(({ spools }) => spools), progress));
  const summary = $derived(organizeSummary(cards));
  const unplacedCount = $derived(cards.filter((item) => !item.target).length);
  const movesCount = $derived(cards.filter((item) => isOrganizeMove(item)).length);
  const hasDecisions = $derived(summary.placed + summary.missing > 0);
  const hasPlan = $derived(Object.keys(progress.plan).length > 0);
  const pendingCards = $derived(cards.filter((item) => item.status === "pending" && !skipped.has(item.key)));
  const card = $derived((focusedKey ? pendingCards.find((item) => item.key === focusedKey) : undefined) ?? pendingCards[0]);
  const shelves = $derived(
    organizeShelves(cards, progress.layout, progress.lockedSlots, progress.unitOrder),
  );
  const knownLocations = $derived(
    [
      ...new Set(
        shelves.flatMap((shelf) =>
          shelf.tiers.flatMap((tier) =>
            tier.slots.map((slot) => slot.location).filter(Boolean),
          ),
        ),
      ),
    ],
  );
  const cardShelfLocator = $derived.by(() => {
    if (!card?.target) return null;
    const pos = parseShelfPosition(card.target);
    if (!pos.slot) return null;
    const shelf = shelves.find((item) => item.unit === pos.unit);
    const tier = shelf?.tiers.find((item) => item.tier === pos.tier);
    if (!tier || tier.slots.length <= 1) return null;
    return { unit: pos.unit, tier: pos.tier, targetSlot: pos.slot, slots: tier.slots };
  });
  const found = $derived(findOrganizeCards(cards, query));
  const filtered = $derived(
    statusFilter === "all"
      ? found
      : statusFilter === "unplaced"
        ? found.filter((item) => !item.target)
        : statusFilter === "moves"
          ? found.filter((item) => isOrganizeMove(item))
          : found.filter((item) => item.status === statusFilter),
  );
  const filteredPending = $derived(filtered.filter((item) => item.status === "pending"));
  const matches = $derived(
    query.trim() || statusFilter !== "all" ? new Set(filtered.map((item) => item.key)) : null,
  );
  const missing = $derived(cards.filter((item) => item.status === "missing"));
  const tigertagRacks = $derived(
    inventories.flatMap((inv) =>
      "racks" in inv && Array.isArray(inv.racks)
        ? (inv.racks as readonly { name: string; level: number; position: number; depth?: number; printer?: unknown }[]).filter((rack) => !rack.printer)
        : [],
    ),
  );

  let busy = $state(false);
  let writeStatus = $state<HTMLDivElement>();
  /** Location updates for server inventories only; files are never written here. */
  const writes = $derived(
    [...planOrganizeLocations(inventories, progress)].flatMap(([source, changes]) => {
      const writable = WRITABLE_API_SOURCES.find((id) => id === source);
      const loaded = inventories.find((inventory) => inventory.source === source);
      return writable && changes.length && loaded?.origin === "api"
        ? [{ source: writable, changes }]
        : [];
    }),
  );

  async function writeLocations(source: WritableSourceId): Promise<void> {
    const changes = writes.find((entry) => entry.source === source)?.changes;
    const applying = session;
    if (busy || !applying || !writeStatus || !changes) return;
    busy = true;
    try {
      const controller = createWorkspaceApply(
        applying,
        () => onInventoryRefresh(applying),
        undefined,
        undefined,
        true,
      );
      await controller.run(source, changes, writeStatus);
    } finally {
      busy = false;
    }
  }

  function update(next: OrganizeState): void {
    progress = next;
    saved = write(local, KEY, serializeOrganizeState(next));
  }

  // The assistant saves progress on its own; take it over, or the next change here would undo it.
  $effect(() => {
    const reload = () => {
      history = [...history.slice(-49), progress];
      progress = loadState();
    };
    document.addEventListener(ORGANIZE_CHANGED, reload);
    return () => document.removeEventListener(ORGANIZE_CHANGED, reload);
  });

  function change(next: OrganizeState): void {
    history = [...history.slice(-49), progress];
    update(next);
  }

  function decide(target: OrganizeCard, status: OrganizeStatus): void {
    focusedKey = null;
    editingCardLocation = false;
    change(decideOrganizeCard(progress, target, status, new Date()));
    message = tr(status === "placed" ? "app.org.decidedPlaced" : "app.org.decidedMissing", { name: title(target) });
  }

  function decideBatch(targets: readonly OrganizeCard[], status: OrganizeStatus): void {
    if (targets.length === 0) return;
    change(decideOrganizeCards(progress, targets, status, new Date()));
    message = tr("app.org.decidedBatchPlaced", { count: targets.length });
  }

  function resetAnswers(): void {
    if (!hasDecisions) return;
    focusedKey = null;
    editingCardLocation = false;
    change(resetOrganizeDecisions(progress));
    skipped = new Set();
    message = tr("app.org.answersReset");
  }

  function clearPlan(): void {
    if (!hasPlan) return;
    focusedKey = null;
    editingCardLocation = false;
    change(clearOrganizePlan(progress));
    message = tr("app.org.planCleared");
  }

  function swap(first: OrganizeCard, second: OrganizeCard): void {
    change(swapOrganizeSpools(progress, first, second));
    message = tr("app.org.swapped", { first: title(first), second: title(second) });
  }

  function undo(): void {
    const previous = history.at(-1);
    if (!previous) return;
    focusedKey = null;
    editingCardLocation = false;
    history = history.slice(0, -1);
    update(previous);
    message = tr("app.org.undone");
  }

  function move(key: string, location: string): void {
    if (cards.find((item) => item.key === key)?.target === location) return;
    change(moveOrganizeSpool(progress, key, location));
    message = tr("app.org.moved", { location: location || tr("app.org.noLocationLower") });
  }

  function tryChange(apply: () => OrganizeState, done: string): boolean {
    try {
      change(apply());
      message = done;
      return true;
    } catch (error) {
      message = error instanceof Error ? error.message : tr("app.org.failed");
      return false;
    }
  }

  const addUnit = (name: string, type: StorageType) =>
    tryChange(() => addStorage(progress, name, type), tr("app.org.savedUnit", { name: name.trim() }));
  const removeUnit = (unit: string) =>
    void tryChange(() => removeStorage(progress, cards, unit), tr("app.org.removedUnit", { name: unit }));
  const emptyUnit = (unit: string) =>
    void tryChange(() => emptyStorage(progress, cards, unit), tr("app.org.emptiedUnit", { name: unit }));
  const duplicateUnit = (unit: string) =>
    void tryChange(() => duplicateStorage(progress, unit), tr("app.org.duplicatedUnit", { name: unit }));
  const moveUnit = (unit: string, direction: -1 | 1) =>
    change(
      moveStorageUnit(
        progress,
        unit,
        direction,
        shelves.map((shelf) => shelf.unit),
      ),
    );
  const renameUnit = (oldUnit: string, newUnit: string) =>
    tryChange(() => renameStorage(progress, oldUnit, newUnit), tr("app.org.renamedUnit", { name: newUnit.trim() }));
  const saveType = (type: StorageType) =>
    tryChange(() => saveStorageType(progress, type), tr("app.org.savedType", { name: type.name.trim() }));
  const removeType = (name: string) =>
    void tryChange(() => removeStorageType(progress, name), tr("app.org.removedType", { name }));

  const useTemplate = (id: string) =>
    void tryChange(() => applyStorageTemplate(progress, id), tr("app.org.templateApplied"));

  function arrange(options: {
    skipEmpty?: boolean;
    keepPlaced?: boolean;
    grouping?: ArrangeGrouping;
    sortBy?: readonly ArrangeSortKey[];
    neutralsBack?: boolean;
    smallSpoolsToBins?: boolean;
  } = {}): void {
    const arranged = arrangeOrganizeSpools(progress, cards, options);
    change(arranged.state);
    const breakdown = arranged.unplacedBreakdown;
    message = arranged.unplaced
      ? breakdown
        ? tr("app.org.arrangedSomeBreakdown", {
            count: arranged.unplaced,
            dry: breakdown.dry,
            open: breakdown.open,
          })
        : tr("app.org.arrangedSome", { count: arranged.unplaced })
      : tr("app.org.arrangedAll");
  }

  function updateArrangeConfig(config: ArrangeConfig): void {
    change({
      ...progress,
      arrangeConfig: {
        grouping: config.grouping,
        sortBy: [...config.sortBy],
        neutralsBack: Boolean(config.neutralsBack),
        smallSpoolsToBins: Boolean(config.smallSpoolsToBins),
      },
    });
  }

  function updateDryMaterials(materials: string[]): void {
    change({ ...progress, dryMaterials: materials });
  }

  function toggleLock(location: string): void {
    const wasLocked = progress.lockedSlots.includes(location);
    change(toggleLockedSlot(progress, location));
    message = tr(wasLocked ? "app.org.slotUnlocked" : "app.org.slotLocked", { location });
  }

  function toggleLockTier(locations: readonly string[]): void {
    if (!locations.length) return;
    const locked = new Set(progress.lockedSlots);
    const allLocked = locations.every((loc) => locked.has(loc));
    let next = progress;
    for (const loc of locations) {
      const isLocked = locked.has(loc);
      if (allLocked ? isLocked : !isLocked) {
        next = toggleLockedSlot(next, loc);
      }
    }
    if (next !== progress) {
      change(next);
      message = tr(allLocked ? "app.org.tierUnlocked" : "app.org.tierLocked", {
        count: locations.length,
      });
    }
  }

  function importRacks(): void {
    if (!tigertagRacks.length) return;
    change(importTigertagRacks(progress, tigertagRacks));
    message = tr("app.org.importedTigertagRacks", { count: tigertagRacks.length });
  }

  function chooseView(next: View): void {
    view = next;
    write(local, VIEW_KEY, next);
  }

  function skip(target: OrganizeCard): void {
    focusedKey = null;
    editingCardLocation = false;
    skipped = new Set([...skipped, target.key]);
    message = tr("app.org.skipped", { name: title(target) });
  }

  function title({ spool }: OrganizeCard): string {
    return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || tr("app.org.unnamed");
  }

  function onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog")) return;
    if (view !== "cards") return;
    if (event.key === "ArrowRight" && card) decide(card, "placed");
    else if (event.key === "ArrowLeft" && card) decide(card, "missing");
    else if (event.key === "ArrowDown" && card) skip(card);
    else if ((event.key === "z" || event.key === "Z") && history.length) undo();
    else return;
    event.preventDefault();
  }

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
    if (cancelled || !card || Math.abs(distance) < SWIPE_DISTANCE) return;
    decide(card, distance > 0 ? "placed" : "missing");
  }

  async function importFile(event: Event, kind: "plan" | "progress"): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (kind === "plan") {
        const plan = parseOrganizePlan(text);
        update({ ...progress, plan });
        message = tr("app.org.planLoaded", { count: Object.keys(plan).length });
      } else {
        update(parseOrganizeState(text));
        message = tr("app.org.progressLoaded");
      }
      skipped = new Set();
      history = [];
    } catch (error) {
      message = error instanceof Error ? error.message : tr("app.org.unreadable");
    } finally {
      input.value = "";
    }
  }

  // The shared helper attaches the link and revokes the URL later, so the download is not cut off.
  const downloadProgress = (): void =>
    download("spoolsync-organize.json", serializeOrganizeState(progress), "application/json");
  const downloadPlan = (): void =>
    download("spoolsync-storage-plan.csv", serializeOrganizePlan(cards), "text/csv;charset=utf-8");

  async function copyMoves(): Promise<void> {
    const text = formatOrganizeMoves(cards);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      message = tr("app.org.movesCopied", { count: movesCount });
    } catch {
      message = tr("app.org.failed");
    }
  }

  function filterCount(filter: StatusFilter): number {
    if (filter === "all") return summary.total;
    if (filter === "unplaced") return unplacedCount;
    if (filter === "moves") return movesCount;
    return summary[filter];
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet swatch(colors: readonly string[])}
  <span class="swatch" aria-hidden="true"
    style:background={colors.length > 1
      ? `linear-gradient(135deg, ${colors.map((color) => `#${color}`).join(", ")})`
      : colors[0] ? `#${colors[0]}` : "var(--secondary)"}></span>
{/snippet}

{#snippet answers(item: OrganizeCard)}
  <span class="answers">
    {#if item.status === "pending"}
      <ButtonRoot class="button secondary" aria-label={tr("app.org.notAvailableAria", { name: `${title(item)} #${item.spool.sourceId}` })}
        onclick={() => decide(item, "missing")}>{tr("app.org.notAvailable")}</ButtonRoot>
      <ButtonRoot class="button secondary" aria-label={tr("app.org.inPlaceAria", { name: `${title(item)} #${item.spool.sourceId}` })}
        onclick={() => decide(item, "placed")}>{tr("app.org.inPlace")}</ButtonRoot>
    {:else}
      <ButtonRoot class="button secondary" aria-label={tr("app.org.checkAgainAria", { name: `${title(item)} #${item.spool.sourceId}` })}
        onclick={() => change(clearOrganizeDecision(progress, item.key))}>
        {tr("app.org.checkAgain", { status: tr(item.status === "missing" ? "app.org.notAvailable" : "app.org.inPlace") })}
      </ButtonRoot>
    {/if}
  </span>
{/snippet}

{#snippet row(item: OrganizeCard)}
  <li>
    {@render swatch(item.spool.colors)}
    <span class="name">{title(item)} <span class="meta">#{item.spool.sourceId}</span></span>
    <span class="where">
      {#if isOrganizeMove(item)}
        <span class="meta">{item.spool.location?.trim() || tr("app.org.none")} → </span>
      {/if}
      {item.target || tr("app.org.noLocation")}
    </span>
    {@render answers(item)}
  </li>
{/snippet}

<section aria-labelledby="organize-title">
  <header>
    <h1 class="page-heading" id="organize-title">{tr("app.nav.organize")}</h1>
    <p class="page-description">
      {tr("app.org.intro")}
    </p>
    <Collapsible.Root class="org-guide">
      <Collapsible.Trigger class="org-guide-trigger">{tr("app.org.guideToggle")}</Collapsible.Trigger>
      <Collapsible.Panel>
        <ol class="org-guide-steps">
          <li>{tr("app.org.guideStep1")}</li>
          <li>{tr("app.org.guideStep2")}</li>
          <li>{tr("app.org.guideStep3")}</li>
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  </header>

  {#if !saved}
    <p class="notice" role="status">{tr("app.org.notSaved")}</p>
  {/if}

  {#if cards.length === 0}
    <section class="empty-state">
      <h2 class="section-heading">{tr("app.rev.emptyTitle")}</h2>
      <div class="button-row">
        <a class="button" href="#/load">{tr("app.page.loadInventories")}</a>
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>{tr("app.load.start.trySamples")}</ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <p class="counts">
      {#each tr("app.org.counts", { placed: "\u0000", missing: "\u0001", pending: "\u0002" }).split(/([\u0000-\u0002])/) as part, index (index)}{#if part === "\u0000"}<strong>{summary.placed}</strong>{:else if part === "\u0001"}<strong>{summary.missing}</strong>{:else if part === "\u0002"}<strong>{summary.pending}</strong>{:else}{part}{/if}{/each}
    </p>
    <progress max={summary.total} value={summary.total - summary.pending} aria-label={tr("app.org.checked")}></progress>

    <div class="views" role="group" aria-label={tr("app.org.view")}>
      {#each VIEWS as item (item.id)}
        <ToggleRoot class="button secondary" pressed={view === item.id}
          onPressedChange={() => chooseView(item.id)}>{tr(`app.org.view.${item.id}`)}</ToggleRoot>
      {/each}
    </div>
    {#if view !== "cards"}
      <div class="views" role="group" aria-label={tr("app.org.filter")}>
        {#each STATUS_FILTERS as filter (filter)}
          <ToggleRoot class="button secondary" pressed={statusFilter === filter}
            onPressedChange={() => (statusFilter = filter)}>
            {tr(`app.org.filter.${filter}`, { count: filterCount(filter) })}
          </ToggleRoot>
        {/each}
      </div>
    {/if}
    <label class="visually-hidden" for="organize-find">{tr("app.org.find")}</label>
    <input id="organize-find" type="search" bind:value={query} placeholder={tr("app.org.findHint")}
      onkeydown={(event) => {
        if (event.key === "Escape" && query) {
          event.preventDefault();
          query = "";
          return;
        }
        if (event.key === "Enter" && view === "cards" && found.length === 1) {
          event.preventDefault();
          const target = found[0]!;
          if (target.status === "pending") {
            if (skipped.has(target.key)) {
              const next = new Set(skipped);
              next.delete(target.key);
              skipped = next;
            }
            focusedKey = target.key;
            message = tr("app.org.scannedJump", {
              name: title(target),
              location: target.target || tr("app.org.noLocation"),
            });
          } else {
            message = tr("app.org.scannedStatus", {
              name: title(target),
              status: target.status === "placed" ? tr("app.org.inPlace") : tr("app.org.notAvailable"),
              location: target.target || tr("app.org.noLocation"),
            });
          }
          event.currentTarget.select();
        }
      }} />
    <div class="actions">
      <ButtonRoot class="button secondary" disabled={!history.length} onclick={undo}>{tr("app.match.undo")}</ButtonRoot>
      {#if view !== "cards" && filteredPending.length > 0}
        <ButtonRoot class="button secondary" onclick={() => decideBatch(filteredPending, "placed")}>
          {tr("app.org.markShownPlaced", { count: filteredPending.length })}
        </ButtonRoot>
      {/if}
      <ButtonRoot class="button secondary" disabled={!hasDecisions} onclick={resetAnswers}>{tr("app.org.resetAnswers")}</ButtonRoot>
      <ButtonRoot class="button secondary" disabled={!hasPlan} onclick={clearPlan}>{tr("app.org.clearPlan")}</ButtonRoot>
      {#if movesCount > 0}
        <ButtonRoot class="button secondary" onclick={() => void copyMoves()}>{tr("app.org.copyMoves")}</ButtonRoot>
      {/if}
    </div>
    <p class="status" role="status">{message}</p>

    {#if view === "cards"}
      {#if matches}
        {#if found.length}
          <ul class="list">{#each found.slice(0, 50) as item (item.key)}{@render row(item)}{/each}</ul>
        {:else}
          <p class="status">{tr("app.org.noMatch")}</p>
        {/if}
      {/if}
    {#if card}
      {@const meters = estimatedFilamentMeters(card.spool)}
      {@const fillPct = spoolFillPercent(card.spool)}
      <article class="card" aria-label={tr("app.org.toCheck")} style:translate={`${drag}px 0`}
        style:rotate={`${drag / 40}deg`}
        data-swipe={drag >= SWIPE_DISTANCE ? "placed" : drag <= -SWIPE_DISTANCE ? "missing" : undefined}
        onpointerdown={startDrag} onpointermove={moveDrag}
        onpointerup={() => endDrag()} onpointercancel={() => endDrag(true)}>
        <div class="card-top">
          <span class="card-pill">{tr("app.org.cardProgress", { current: 1, total: pendingCards.length })}</span>
          <span class="card-pill">{SOURCE_LABELS[card.spool.source]}</span>
        </div>
        {#if drag >= SWIPE_DISTANCE / 2}
          <span class="swipe-stamp swipe-stamp--placed" aria-hidden="true">{tr("app.org.inPlace")}</span>
        {:else if drag <= -SWIPE_DISTANCE / 2}
          <span class="swipe-stamp swipe-stamp--missing" aria-hidden="true">{tr("app.org.notAvailable")}</span>
        {/if}
        {#if isOrganizeMove(card)}
          <p class="move-from">{tr("app.org.moveFrom", { location: card.spool.location?.trim() || tr("app.org.none") })}</p>
        {/if}
        <p class="target">{card.target || tr("app.org.noLocationSet")}</p>
        {#if cardShelfLocator}
          <div class="mini-shelf" role="img" aria-label={tr("app.org.miniMapLabel", { unit: cardShelfLocator.unit })}>
            {#each cardShelfLocator.slots as slot (slot.slot)}
              <span
                class="mini-slot"
                data-target={slot.slot === cardShelfLocator.targetSlot ? "true" : undefined}
                data-occupied={slot.cards.length > 0 ? "true" : undefined}
              >{slot.slot}</span>
            {/each}
          </div>
        {/if}
        {@render swatch(card.spool.colors)}
        <h2>{title(card)}</h2>
        <p class="meta">
          #{card.spool.sourceId}{#if card.spool.diameter}{" · "}{card.spool.diameter} mm{/if}{#if card.spool.remainingWeight !== null}{" · "}{tr("app.org.left", { grams: Math.round(card.spool.remainingWeight) })}{/if}{#if meters !== null}{" · "}{tr("app.org.metersLeft", { meters })}{/if}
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
      <div class="actions">
        <ButtonRoot class="button secondary" onclick={() => card && decide(card, "missing")}>← {tr("app.org.notAvailable")}</ButtonRoot>
        <ButtonRoot class="button secondary" onclick={() => card && skip(card)}>{tr("app.org.skip")}</ButtonRoot>
        <ButtonRoot class="button" onclick={() => card && decide(card, "placed")}>{tr("app.org.inPlace")} →</ButtonRoot>
        <ButtonRoot class="button secondary" onclick={() => {
          editingCardLocation = !editingCardLocation;
          cardLocationDraft = card?.target ?? "";
        }}>{tr("app.org.changeLocation")}</ButtonRoot>
      </div>
      {#if editingCardLocation}
        <form class="card-location-form" onsubmit={(event) => {
          event.preventDefault();
          if (!card) return;
          move(card.key, cardLocationDraft.trim());
          editingCardLocation = false;
        }}>
          <label class="visually-hidden" for="card-location-input">{tr("app.org.changeLocation")}</label>
          <input id="card-location-input" type="text" list="organize-card-locations" bind:value={cardLocationDraft}
            placeholder={tr("app.org.noLocationSet")} />
          <datalist id="organize-card-locations">
            {#each knownLocations as loc (loc)}<option value={loc}></option>{/each}
          </datalist>
          <ButtonRoot type="submit" class="button secondary">{tr("app.org.setLocation")}</ButtonRoot>
          <ButtonRoot type="button" class="button secondary" onclick={() => (editingCardLocation = false)}>{tr("app.org.close")}</ButtonRoot>
        </form>
      {/if}
      <p class="card-help">{tr("app.org.cardHelp")}</p>
    {:else}
      <section class="empty-state">
        <h2 class="section-heading">{summary.pending ? tr("app.org.onlySkipped") : tr("app.org.allChecked")}</h2>
        {#if summary.pending}
          <ButtonRoot class="button" onclick={() => (skipped = new Set())}>{tr("app.org.goSkipped")}</ButtonRoot>
        {/if}
      </section>
    {/if}
    {#if missing.length}
      <section class="section-block">
        <h2 class="section-heading">{tr("app.org.notAvailableCount", { count: missing.length })}</h2>
        <ul class="list">{#each missing as item (item.key)}{@render row(item)}{/each}</ul>
      </section>
    {/if}
    {:else if view === "list"}
      {#if filtered.length}
        <ul class="list">{#each filtered as item (item.key)}{@render row(item)}{/each}</ul>
      {:else}
        <p class="status">{tr("app.org.noMatch")}</p>
      {/if}
    {:else if view === "grid"}
      {#if filtered.length}
        <ul class="grid">
          {#each filtered as item (item.key)}
            <li data-status={item.status}>
              {@render swatch(item.spool.colors)}
              <span class="name">{title(item)}</span>
              <span class="meta">#{item.spool.sourceId} · {item.target || tr("app.org.noLocation")}</span>
              {@render answers(item)}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="status">{tr("app.org.noMatch")}</p>
      {/if}
    {:else}
      <OrganizeShelfMap {cards} {progress} {matches} onMove={move} onSwap={swap} onDecide={decide} onDecideBatch={decideBatch}
        onAddStorage={addUnit} onRemoveStorage={removeUnit} onEmptyStorage={emptyUnit} onRenameStorage={renameUnit}
        onDuplicateStorage={duplicateUnit} onMoveUnit={moveUnit} onSaveType={saveType} onRemoveType={removeType}
        onTemplate={useTemplate} onArrange={arrange} onUpdateArrangeConfig={updateArrangeConfig} onToggleLock={toggleLock} onToggleLockTier={toggleLockTier}
        onUpdateDryMaterials={updateDryMaterials} tigertagRacksCount={tigertagRacks.length} onImportTigertagRacks={importRacks} />
    {/if}

    {#each writes as { source, changes } (source)}
      <section class="section-block">
        <h2 class="section-heading">{tr("app.org.writeTitle", { service: SOURCE_LABELS[source] })}</h2>
        <p class="page-description">
          {tr("app.org.writeText", { count: changes.length })}
        </p>
        <Collapsible.Root class="preview-changes">
          <Collapsible.Trigger class="preview-changes-trigger">{tr("app.org.preview")}</Collapsible.Trigger>
          <Collapsible.Panel>
            <ul class="list">
              {#each changes as change, index (index)}
                {#if change.kind === "update"}
                  <li>
                    <span class="name">#{change.spool.sourceId}</span>
                    {#each change.changes as item (item.field)}
                      <span class="where">{item.from || tr("app.org.none")} → {item.to}</span>
                    {/each}
                  </li>
                {/if}
              {/each}
            </ul>
          </Collapsible.Panel>
        </Collapsible.Root>
        <div class="actions">
          <ButtonRoot class="button" disabled={busy} onclick={() => writeLocations(source)}>
            {tr("app.org.write", { count: changes.length })}
          </ButtonRoot>
        </div>
      </section>
    {/each}
    <div bind:this={writeStatus} aria-live="polite"></div>

  {/if}

  <section class="section-block">
    <h2 class="section-heading">{tr("app.org.files")}</h2>
    <p class="page-description">
      {#each tr("app.org.filesText", { id: "\u0000", location: "\u0001", command: "\u0002" }).split(/([\u0000-\u0002])/) as part, index (index)}{#if part === "\u0000"}<code>ID</code>{:else if part === "\u0001"}<code>Location</code>{:else if part === "\u0002"}<code>spoolsync organize</code>{:else}{part}{/if}{/each}
    </p>
    <div class="actions">
      <label class="file">{tr("app.org.planFile")}<input type="file" accept=".csv,text/csv" onchange={(event) => importFile(event, "plan")} /></label>
      <label class="file">{tr("app.org.progressFile")}<input type="file" accept=".json,application/json" onchange={(event) => importFile(event, "progress")} /></label>
      <ButtonRoot class="button secondary" onclick={downloadProgress}>{tr("app.org.download")}</ButtonRoot>
      {#if cards.length > 0}
        <ButtonRoot class="button secondary" onclick={downloadPlan}>{tr("app.org.downloadPlan")}</ButtonRoot>
      {/if}
    </div>
  </section>
</section>

<style>
  .counts { margin: 20px 0 6px; font-size: 14px; }
  progress {
    display: block;
    width: 100%;
    max-width: 34rem;
    height: 8px;
    appearance: none;
    border: 1px solid var(--line);
    border-radius: 999px;
    overflow: hidden;
    background: var(--secondary);
    accent-color: var(--primary);
  }
  progress::-webkit-progress-bar { background: var(--secondary); }
  progress::-webkit-progress-value { background: var(--primary); border-radius: 999px; }
  progress::-moz-progress-bar { background: var(--primary); border-radius: 999px; }
  .card {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 10px;
    max-width: 30rem;
    margin-top: 16px;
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
  .card-top { display: flex; justify-content: space-between; width: 100%; gap: 8px; }
  .card-pill { padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 11px; color: var(--muted); }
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
  .swipe-stamp--placed { right: 16px; color: var(--success); }
  .swipe-stamp--missing { left: 16px; color: var(--danger); }
  .move-from { margin: 0; padding: 3px 10px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); font-size: 12px; font-weight: 600; }
  .card-fill { width: 100%; max-width: 14rem; height: 6px; border-radius: 999px; background: var(--secondary); overflow: hidden; }
  .card-fill-bar { display: block; height: 100%; border-radius: 999px; background: var(--primary); }
  .card-notes { max-width: 24rem; overflow-wrap: anywhere; }
  .card-location-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 30rem; margin-top: 10px; }
  .card-location-form input { flex: 1 1 12rem; min-height: 38px; padding: 0 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); }
  .card-help { max-width: 30rem; margin: 10px 0 0; font-size: 12px; color: var(--muted); }
  .mini-shelf { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; max-width: 100%; padding: 6px 8px; border: 1px solid var(--line); border-radius: 10px; background: var(--secondary); }
  .mini-slot { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 4px; border: 1px solid var(--line); border-radius: 5px; font-size: 10px; color: var(--muted); background: var(--paper); }
  .mini-slot[data-occupied="true"] { border-color: var(--line-strong); color: var(--ink); }
  .mini-slot[data-target="true"] { border-color: var(--primary); background: var(--primary); color: var(--primary-ink, #fff); font-weight: 700; transform: scale(1.08); }
  :global(.org-guide) { margin-top: 8px; }
  :global(.org-guide-trigger) { border: 0; background: transparent; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; padding: 4px 0; text-align: start; }
  :global(.org-guide-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  .org-guide-steps { margin: 6px 0 0; padding-inline-start: 18px; display: grid; gap: 4px; font-size: 13px; color: var(--muted); }
  .card[data-swipe="placed"] { border-color: var(--success); }
  .card[data-swipe="missing"] { border-color: var(--danger); }
  .card h2 { margin: 0; font-size: 20px; overflow-wrap: anywhere; }
  .card .swatch { width: 96px; height: 96px; }
  .target { margin: 0; font-size: 22px; font-weight: 760; color: var(--accent-text); }
  .meta { color: var(--muted); font-size: 13px; }
  .card .meta { margin: 0; }
  .swatch { flex: none; width: 18px; height: 18px; border: 1px solid color-mix(in oklab, var(--ink) 28%, transparent); border-radius: 50%; }
  .actions { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; margin-top: 14px; }
  input[type="search"] {
    display: block;
    width: 100%;
    max-width: 30rem;
    min-height: 42px;
    margin-top: 8px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--paper);
    color: var(--ink);
  }
  .list { margin: 12px 0 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
  .list li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .name { min-width: 0; font-weight: 650; font-size: 14px; }
  .where { margin-inline-start: auto; font-size: 13px; }
  .views { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .views :global([aria-pressed="true"]) { border-color: var(--primary); background: var(--accent-soft); }
  :global(.preview-changes) { margin-top: 8px; }
  :global(.preview-changes-trigger) { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; padding: 4px 0; text-align: start; }
  :global(.preview-changes-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  .answers { display: flex; flex-wrap: wrap; gap: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 11rem), 1fr)); gap: 10px; margin: 12px 0 0; padding: 0; list-style: none; }
  .grid li { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 12px; border: 2px solid var(--line); border-radius: 12px; background: var(--paper); text-align: center; }
  .grid li[data-status="placed"] { border-color: var(--success); }
  .grid li[data-status="missing"] { border-color: var(--danger); border-style: dashed; }
  .grid .swatch { width: 48px; height: 48px; }
  .grid .answers { justify-content: center; margin-top: auto; padding-top: 4px; }
  .file { display: grid; gap: 4px; font-size: 13px; }
</style>
