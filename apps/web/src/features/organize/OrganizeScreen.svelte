<script lang="ts">
  import {
    SOURCE_LABELS,
    type LoadResult,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import { spoolName } from "@spoolsync/core/core/spool-name";
  import {
    addStorage,
    applyStorageTemplate,
    arrangeOrganizeSpools,
    clearOrganizeDecision,
    clearOrganizePlan,
    decideOrganizeCard,
    decideOrganizeCards,
    defaultOrganizeState,
    filterOrganizeCards,
    duplicateStorage,
    emptyStorage,
    findOrganizeCards,
    formatOrganizeMoves,
    importTigertagRacks,
    locateShelfSlot,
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
    ORGANIZE_STATUS_FILTERS,
    organizeLocationWrites,
    parseOrganizePlan,
    parseOrganizeState,
    serializeOrganizePlan,
    serializeOrganizeState,
    shelfLocations,
    storageRacks,
    swapOrganizeSpools,
    toggleLockedSlot,
    toggleLockedTier,
    type ArrangeConfig,
    type ArrangeGrouping,
    type ArrangeSortKey,
    type OrganizeCard,
    type OrganizeState,
    type OrganizeStatus,
    type OrganizeStatusFilter,
    type StorageType,
  } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
  import { onDestroy } from "svelte";

  import { download } from "../../browser/file-download";
  import { tr } from "../../i18n";
  import { diagonalSwatch } from "../inventory/inventory-table";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import { ORGANIZE_CHANGED } from "./organize-events";
  import { organizeStore } from "./organize-store";

  let sampleStatus = $state("");

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { createWorkspaceApply } from "../apply/workspace-apply";
  import { WRITABLE_API_SOURCES } from "../sources/server-connections";
  import OrganizeCheckCard from "./OrganizeCheckCard.svelte";
  import OrganizeShelfMap from "./OrganizeShelfMap.svelte";

  const VIEW_KEY = "spoolsync:organize-view";
  const VIEWS = [{ id: "cards" }, { id: "list" }, { id: "grid" }, { id: "shelves" }] as const;
  type View = (typeof VIEWS)[number]["id"];

  let {
    inventories,
    session,
    onInventoryRefresh,
  }: {
    inventories: readonly LoadResult[];
    session: SyncSession | null;
    onInventoryRefresh: (appliedSession: SyncSession) => void;
  } = $props();

  const loadState = (): OrganizeState => organizeStore.load() ?? defaultOrganizeState();

  let progress = $state.raw(loadState());
  let skipped = $state.raw<ReadonlySet<string>>(new Set());
  /** States before each change, newest last, for undo. */
  let history = $state.raw<OrganizeState[]>([]);
  let view = $state<View>(VIEWS.find(({ id }) => id === read(local, VIEW_KEY))?.id ?? "cards");
  let statusFilter = $state<OrganizeStatusFilter>("all");
  let query = $state("");
  let message = $state("");
  let saved = $state(true);
  let editingCardLocation = $state(false);
  let cardLocationDraft = $state("");
  let focusedKey = $state<string | null>(null);
  let importRevision = 0;
  onDestroy(() => {
    importRevision++;
  });

  const cards = $derived(
    organizeCards(
      inventories.flatMap(({ spools }) => spools),
      progress,
    ),
  );
  const summary = $derived(organizeSummary(cards));
  const unplacedCount = $derived(cards.filter((item) => !item.target).length);
  const movesCount = $derived(cards.filter((item) => isOrganizeMove(item)).length);
  const hasDecisions = $derived(summary.placed + summary.missing > 0);
  const hasPlan = $derived(Object.keys(progress.plan).length > 0);
  const pendingCards = $derived(
    cards.filter((item) => item.status === "pending" && !skipped.has(item.key)),
  );
  const card = $derived(
    (focusedKey ? pendingCards.find((item) => item.key === focusedKey) : undefined) ??
      pendingCards[0],
  );
  const shelves = $derived(
    organizeShelves(cards, progress.layout, progress.lockedSlots, progress.unitOrder),
  );
  const knownLocations = $derived(shelfLocations(shelves));
  const cardShelfLocator = $derived(card ? locateShelfSlot(shelves, card.target) : null);
  const found = $derived(findOrganizeCards(cards, query));
  const filtered = $derived(filterOrganizeCards(found, statusFilter));
  const filteredPending = $derived(filtered.filter((item) => item.status === "pending"));
  const matches = $derived(
    query.trim() || statusFilter !== "all" ? new Set(filtered.map((item) => item.key)) : null,
  );
  const missing = $derived(cards.filter((item) => item.status === "missing"));
  const tigertagRacks = $derived(storageRacks(inventories));

  let busy = $state(false);
  let writeStatus = $state<HTMLDivElement>();
  const writes = $derived(organizeLocationWrites(inventories, progress, WRITABLE_API_SOURCES));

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
    saved = organizeStore.save(next);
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
    message = tr(status === "placed" ? "app.org.decidedPlaced" : "app.org.decidedMissing", {
      name: title(target),
    });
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
    tryChange(
      () => addStorage(progress, name, type),
      tr("app.org.savedUnit", { name: name.trim() }),
    );
  const removeUnit = (unit: string) =>
    void tryChange(
      () => removeStorage(progress, cards, unit),
      tr("app.org.removedUnit", { name: unit }),
    );
  const emptyUnit = (unit: string) =>
    void tryChange(
      () => emptyStorage(progress, cards, unit),
      tr("app.org.emptiedUnit", { name: unit }),
    );
  const duplicateUnit = (unit: string) =>
    void tryChange(
      () => duplicateStorage(progress, unit),
      tr("app.org.duplicatedUnit", { name: unit }),
    );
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
    tryChange(
      () => renameStorage(progress, oldUnit, newUnit, cards),
      tr("app.org.renamedUnit", { name: newUnit.trim() }),
    );
  const saveType = (type: StorageType) =>
    tryChange(
      () => saveStorageType(progress, type),
      tr("app.org.savedType", { name: type.name.trim() }),
    );
  const removeType = (name: string) =>
    void tryChange(() => removeStorageType(progress, name), tr("app.org.removedType", { name }));

  const useTemplate = (id: string) =>
    void tryChange(() => applyStorageTemplate(progress, id), tr("app.org.templateApplied"));

  function arrange(
    options: {
      skipEmpty?: boolean;
      keepPlaced?: boolean;
      grouping?: ArrangeGrouping;
      sortBy?: readonly ArrangeSortKey[];
      neutralsBack?: boolean;
      smallSpoolsToBins?: boolean;
    } = {},
  ): void {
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
    const next = toggleLockedTier(progress, locations);
    if (next.state === progress) return;
    change(next.state);
    message = tr(next.locked ? "app.org.tierLocked" : "app.org.tierUnlocked", {
      count: locations.length,
    });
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

  const title = ({ spool }: OrganizeCard): string => spoolName(spool) || tr("app.org.unnamed");

  function onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog"))
      return;
    if (view !== "cards") return;
    if (event.key === "ArrowRight" && card) decide(card, "placed");
    else if (event.key === "ArrowLeft" && card) decide(card, "missing");
    else if (event.key === "ArrowDown" && card) skip(card);
    else if ((event.key === "z" || event.key === "Z") && history.length) undo();
    else return;
    event.preventDefault();
  }

  async function importFile(event: Event, kind: "plan" | "progress"): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const revision = ++importRevision;
    try {
      const text = await file.text();
      if (revision !== importRevision) return;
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
      if (revision !== importRevision) return;
      message = error instanceof Error ? error.message : tr("app.org.unreadable");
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

  function filterCount(filter: OrganizeStatusFilter): number {
    if (filter === "all") return summary.total;
    if (filter === "unplaced") return unplacedCount;
    if (filter === "moves") return movesCount;
    return summary[filter];
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet swatch(colors: readonly string[])}
  <span class="swatch" aria-hidden="true" style:background={diagonalSwatch(colors)}></span>
{/snippet}

{#snippet answers(item: OrganizeCard)}
  <span class="answers">
    {#if item.status === "pending"}
      <ButtonRoot
        class="button secondary"
        aria-label={tr("app.org.notAvailableAria", {
          name: `${title(item)} #${item.spool.sourceId}`,
        })}
        onclick={() => decide(item, "missing")}
      >
        {tr("app.org.notAvailable")}
      </ButtonRoot>
      <ButtonRoot
        class="button secondary"
        aria-label={tr("app.org.inPlaceAria", { name: `${title(item)} #${item.spool.sourceId}` })}
        onclick={() => decide(item, "placed")}
      >
        {tr("app.org.inPlace")}
      </ButtonRoot>
    {:else}
      <ButtonRoot
        class="button secondary"
        aria-label={tr("app.org.checkAgainAria", {
          name: `${title(item)} #${item.spool.sourceId}`,
        })}
        onclick={() => change(clearOrganizeDecision(progress, item.key))}
      >
        {tr("app.org.checkAgain", {
          status: tr(item.status === "missing" ? "app.org.notAvailable" : "app.org.inPlace"),
        })}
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
        <span class="meta">{item.spool.location?.trim() || tr("app.org.none")} →</span>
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
      <Collapsible.Trigger class="org-guide-trigger">
        {tr("app.org.guideToggle")}
      </Collapsible.Trigger>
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
        <ButtonRoot class="button secondary" onclick={() => void trySamples()}>
          {tr("app.load.start.trySamples")}
        </ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </section>
  {:else}
    <p class="counts">
      {#each
        tr("app.org.counts", { placed: "\u0000", missing: "\u0001", pending: "\u0002" }).split(
          /([\u0000-\u0002])/,
        ) as part, index (index)
      }
        {#if part === "\u0000"}
          <strong>{summary.placed}</strong>
        {:else if part === "\u0001"}
          <strong>{summary.missing}</strong>
        {:else if part === "\u0002"}
          <strong>{summary.pending}</strong>
        {:else}
          {part}
        {/if}
      {/each}
    </p>
    <progress
      max={summary.total}
      value={summary.total - summary.pending}
      aria-label={tr("app.org.checked")}
    ></progress>

    <div class="views" role="group" aria-label={tr("app.org.view")}>
      {#each VIEWS as item (item.id)}
        <ToggleRoot
          class="button secondary"
          pressed={view === item.id}
          onPressedChange={() => chooseView(item.id)}
        >
          {tr(`app.org.view.${item.id}`)}
        </ToggleRoot>
      {/each}
    </div>
    {#if view !== "cards"}
      <div class="views filters" role="group" aria-label={tr("app.org.filter")}>
        {#each ORGANIZE_STATUS_FILTERS as filter (filter)}
          <ToggleRoot
            class="button secondary"
            pressed={statusFilter === filter}
            onPressedChange={() => (statusFilter = filter)}
          >
            {tr(`app.org.filter.${filter}`, { count: filterCount(filter) })}
          </ToggleRoot>
        {/each}
      </div>
    {/if}
    <label class="visually-hidden" for="organize-find">{tr("app.org.find")}</label>
    <input
      id="organize-find"
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      bind:value={query}
      placeholder={tr("app.org.findHint")}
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
            editingCardLocation = false;
            message = tr("app.org.scannedJump", {
              name: title(target),
              location: target.target || tr("app.org.noLocation"),
            });
          } else {
            message = tr("app.org.scannedStatus", {
              name: title(target),
              status:
                target.status === "placed" ? tr("app.org.inPlace") : tr("app.org.notAvailable"),
              location: target.target || tr("app.org.noLocation"),
            });
          }
          event.currentTarget.select();
        }
      }}
    />
    <div class="actions tools">
      <ButtonRoot class="button secondary" disabled={!history.length} onclick={undo}>
        {tr("app.match.undo")}
      </ButtonRoot>
      {#if view !== "cards" && filteredPending.length > 0}
        <ButtonRoot class="button secondary" onclick={() => decideBatch(filteredPending, "placed")}>
          {tr("app.org.markShownPlaced", { count: filteredPending.length })}
        </ButtonRoot>
      {/if}
      <ButtonRoot class="button secondary" disabled={!hasDecisions} onclick={resetAnswers}>
        {tr("app.org.resetAnswers")}
      </ButtonRoot>
      <ButtonRoot class="button secondary" disabled={!hasPlan} onclick={clearPlan}>
        {tr("app.org.clearPlan")}
      </ButtonRoot>
      {#if movesCount > 0}
        <ButtonRoot class="button secondary" onclick={() => void copyMoves()}>
          {tr("app.org.copyMoves")}
        </ButtonRoot>
      {/if}
    </div>
    <p class="status" role="status">{message}</p>

    {#if view === "cards"}
      {#if query.trim()}
        {#if found.length}
          <ul class="list">
            {#each found.slice(0, 50) as item (item.key)}{@render row(item)}{/each}
          </ul>
        {:else}
          <p class="status">{tr("app.org.noMatch")}</p>
        {/if}
      {/if}
      {#if card}
        <OrganizeCheckCard
          {card}
          total={pendingCards.length}
          locator={cardShelfLocator}
          onDecide={decide}
        />
        <div class="actions decisions">
          <ButtonRoot class="button secondary" onclick={() => card && decide(card, "missing")}>
            ← {tr("app.org.notAvailable")}
          </ButtonRoot>
          <ButtonRoot class="button secondary" onclick={() => card && skip(card)}>
            {tr("app.org.skip")}
          </ButtonRoot>
          <ButtonRoot class="button" onclick={() => card && decide(card, "placed")}>
            {tr("app.org.inPlace")} →
          </ButtonRoot>
          <ButtonRoot
            class="button secondary"
            onclick={() => {
              editingCardLocation = !editingCardLocation;
              cardLocationDraft = card?.target ?? "";
            }}
          >
            {tr("app.org.changeLocation")}
          </ButtonRoot>
        </div>
        {#if editingCardLocation}
          <form
            class="card-location-form"
            onsubmit={(event) => {
              event.preventDefault();
              if (!card) return;
              move(card.key, cardLocationDraft.trim());
              editingCardLocation = false;
            }}
          >
            <label class="visually-hidden" for="card-location-input">
              {tr("app.org.changeLocation")}
            </label>
            <input
              id="card-location-input"
              type="text"
              list="organize-card-locations"
              bind:value={cardLocationDraft}
              placeholder={tr("app.org.noLocationSet")}
            />
            <datalist id="organize-card-locations">
              {#each knownLocations as loc (loc)}<option value={loc}></option>{/each}
            </datalist>
            <ButtonRoot type="submit" class="button">{tr("app.org.setLocation")}</ButtonRoot>
            <ButtonRoot
              type="button"
              class="button secondary"
              onclick={() => (editingCardLocation = false)}
            >
              {tr("app.org.close")}
            </ButtonRoot>
          </form>
        {/if}
        <p class="card-help">{tr("app.org.cardHelp")}</p>
      {:else}
        <section class="empty-state">
          <h2 class="section-heading">
            {summary.pending ? tr("app.org.onlySkipped") : tr("app.org.allChecked")}
          </h2>
          {#if summary.pending}
            <ButtonRoot class="button" onclick={() => (skipped = new Set())}>
              {tr("app.org.goSkipped")}
            </ButtonRoot>
          {/if}
        </section>
      {/if}
      {#if missing.length}
        <section class="section-block">
          <h2 class="section-heading">
            {tr("app.org.notAvailableCount", { count: missing.length })}
          </h2>
          <ul class="list">
            {#each missing as item (item.key)}{@render row(item)}{/each}
          </ul>
        </section>
      {/if}
    {:else if view === "list"}
      {#if filtered.length}
        <ul class="list">
          {#each filtered as item (item.key)}{@render row(item)}{/each}
        </ul>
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
              <span class="meta">
                #{item.spool.sourceId} · {item.target || tr("app.org.noLocation")}
              </span>
              {@render answers(item)}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="status">{tr("app.org.noMatch")}</p>
      {/if}
    {:else}
      <OrganizeShelfMap
        {cards}
        {progress}
        {matches}
        onMove={move}
        onSwap={swap}
        onDecide={decide}
        onDecideBatch={decideBatch}
        onAddStorage={addUnit}
        onRemoveStorage={removeUnit}
        onEmptyStorage={emptyUnit}
        onRenameStorage={renameUnit}
        onDuplicateStorage={duplicateUnit}
        onMoveUnit={moveUnit}
        onSaveType={saveType}
        onRemoveType={removeType}
        onTemplate={useTemplate}
        onArrange={arrange}
        onUpdateArrangeConfig={updateArrangeConfig}
        onToggleLock={toggleLock}
        onToggleLockTier={toggleLockTier}
        onUpdateDryMaterials={updateDryMaterials}
        tigertagRacksCount={tigertagRacks.length}
        onImportTigertagRacks={importRacks}
      />
    {/if}

    {#each writes as { source, changes } (source)}
      <section class="section-block">
        <h2 class="section-heading">
          {tr("app.org.writeTitle", { service: SOURCE_LABELS[source] })}
        </h2>
        <p class="page-description">
          {tr("app.org.writeText", { count: changes.length })}
        </p>
        <Collapsible.Root class="preview-changes">
          <Collapsible.Trigger class="preview-changes-trigger">
            {tr("app.org.preview")}
          </Collapsible.Trigger>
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
      {#each
        tr("app.org.filesText", { id: "\u0000", location: "\u0001", command: "\u0002" }).split(
          /([\u0000-\u0002])/,
        ) as part, index (index)
      }
        {#if part === "\u0000"}
          <code>ID</code>
        {:else if part === "\u0001"}
          <code>Location</code>
        {:else if part === "\u0002"}
          <code>spoolsync organize</code>
        {:else}
          {part}
        {/if}
      {/each}
    </p>
    <div class="actions files">
      <label class="file">
        {tr("app.org.planFile")}<input
          type="file"
          accept=".csv,text/csv"
          onchange={(event) => importFile(event, "plan")}
        />
      </label>
      <label class="file">
        {tr("app.org.progressFile")}<input
          type="file"
          accept=".json,application/json"
          onchange={(event) => importFile(event, "progress")}
        />
      </label>
      <ButtonRoot class="button secondary" onclick={downloadProgress}>
        {tr("app.org.download")}
      </ButtonRoot>
      {#if cards.length > 0}
        <ButtonRoot class="button secondary" onclick={downloadPlan}>
          {tr("app.org.downloadPlan")}
        </ButtonRoot>
      {/if}
    </div>
  </section>
</section>

<style>
  .counts {
    margin: 20px 0 8px;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .counts strong {
    color: var(--ink);
    font-weight: 700;
  }
  progress {
    display: block;
    width: 100%;
    max-width: 34rem;
    height: 10px;
    appearance: none;
    border: 1px solid var(--line);
    border-radius: 999px;
    overflow: hidden;
    background: var(--surface-sunken);
    accent-color: var(--primary);
    box-shadow: inset 0 1px 2px color-mix(in oklab, var(--ink) 6%, transparent);
  }
  progress::-webkit-progress-bar {
    background: var(--surface-sunken);
  }
  progress::-webkit-progress-value {
    background: var(--primary);
    border-radius: 999px;
    transition: inline-size 260ms var(--ease-out);
  }
  progress::-moz-progress-bar {
    background: var(--primary);
    border-radius: 999px;
    transition: inline-size 260ms var(--ease-out);
  }
  .card-location-form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    max-width: 34rem;
    margin-top: 12px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    box-shadow: var(--shadow-xs);
  }
  .card-location-form input {
    flex: 1 1 12rem;
    min-height: 38px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .card-location-form input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .card-help {
    max-width: 34rem;
    margin: 12px auto 0;
    text-align: center;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--muted);
  }
  .card-location-form input:hover:not(:focus) {
    border-color: color-mix(in oklab, var(--ink) 40%, var(--line-strong));
  }
  .name {
    overflow-wrap: anywhere;
  }
  :global(.org-guide) {
    margin-top: 10px;
  }
  :global(.org-guide-trigger) {
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    padding: 4px 8px;
    margin-inline-start: -8px;
    text-align: start;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.org-guide-trigger:hover) {
    background: var(--accent-soft);
  }
  :global(.org-guide-trigger:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .org-guide-steps {
    margin: 8px 0 0;
    padding: 12px 16px 12px 32px;
    display: grid;
    gap: 5px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    font-size: 13px;
    color: var(--muted);
    max-width: 44rem;
  }
  .meta {
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .swatch {
    flex: none;
    width: 20px;
    height: 20px;
    border: 1px solid color-mix(in oklab, var(--ink) 22%, transparent);
    border-radius: 50%;
    box-shadow:
      inset 0 1px 2px color-mix(in oklab, var(--ink) 14%, transparent),
      var(--shadow-xs);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
    margin-top: 14px;
  }
  .actions.decisions {
    justify-content: center;
    margin-top: 16px;
  }
  input[type="search"] {
    display: block;
    width: 100%;
    max-width: 30rem;
    min-height: 42px;
    margin-top: 10px;
    padding: 0 14px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  input[type="search"]:hover:not(:focus) {
    border-color: color-mix(in oklab, var(--ink) 35%, var(--line-strong));
  }
  input[type="search"]:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .list {
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    overflow: clip;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    padding: 11px 14px;
    border-bottom: 1px solid var(--line);
    transition: background-color 120ms var(--ease-out);
  }
  .list li:last-child {
    border-bottom: 0;
  }
  .list li:hover {
    background: color-mix(in oklab, var(--surface-subtle) 75%, transparent);
  }
  .name {
    min-width: 0;
    font-weight: 660;
    font-size: 14px;
  }
  .where {
    margin-inline-start: auto;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .views {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 16px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    max-inline-size: 100%;
  }
  .views :global(.button) {
    min-height: 34px;
    padding: 0 13px;
    border-color: transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    box-shadow: none;
    font-size: 13px;
  }
  .views :global(.button:hover:not(:disabled)) {
    border-color: transparent;
    background: color-mix(in oklab, var(--paper) 65%, transparent);
    color: var(--ink);
    box-shadow: none;
  }
  .views :global([aria-pressed="true"]) {
    border-color: var(--line);
    background: var(--paper);
    color: var(--ink);
    font-weight: 680;
    box-shadow: var(--shadow-xs);
  }
  .views.filters {
    display: flex;
    width: fit-content;
    margin-top: 10px;
    padding: 0;
    border: 0;
    background: transparent;
    gap: 6px;
  }
  .views.filters :global(.button) {
    min-height: 32px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-xs);
  }
  .views.filters :global(.button:hover:not(:disabled)) {
    border-color: var(--line-strong);
    color: var(--ink);
  }
  .views.filters :global([aria-pressed="true"]) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
  }
  :global(.preview-changes) {
    margin-top: 10px;
  }
  :global(.preview-changes-trigger) {
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    padding: 4px 8px;
    margin-inline-start: -8px;
    text-align: start;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.preview-changes-trigger:hover) {
    background: var(--accent-soft);
  }
  :global(.preview-changes-trigger:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));
    gap: 12px;
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
  }
  .grid li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    text-align: center;
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out),
      transform 150ms var(--ease-out);
  }
  .grid li:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  @media (prefers-reduced-motion: no-preference) {
    .grid li:hover {
      transform: translateY(-2px);
    }
  }
  .grid li[data-status="placed"] {
    border-color: color-mix(in oklab, var(--success) 65%, var(--line));
    border-width: 1.5px;
    background: color-mix(in oklab, var(--success) 4%, var(--paper));
  }
  .grid li[data-status="missing"] {
    border-color: color-mix(in oklab, var(--danger) 70%, var(--line));
    border-width: 1.5px;
    border-style: dashed;
    background: color-mix(in oklab, var(--danger) 4%, var(--paper));
  }
  .grid .swatch {
    width: 52px;
    height: 52px;
  }
  .grid .answers {
    justify-content: center;
    margin-top: auto;
    padding-top: 6px;
  }
  .file {
    display: grid;
    gap: 8px;
    flex: 1 1 14rem;
    max-width: 22rem;
    padding: 12px 14px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    font-size: 13px;
    font-weight: 650;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .file:hover {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line-strong));
    background: var(--paper);
  }
  .file input {
    max-width: 100%;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 400;
  }
  .file input::file-selector-button {
    margin-inline-end: 8px;
    min-height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .file input::file-selector-button:hover {
    border-color: var(--primary);
    background: var(--accent-soft);
  }
  .file:focus-within {
    border-style: solid;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
    background: var(--paper);
  }
  .actions.files {
    align-items: stretch;
  }
  /* Housekeeping controls stay compact so the card being checked is not pushed off screen. */
  .actions.tools {
    gap: 6px;
    margin-top: 10px;
  }
  .actions.tools :global(.button) {
    min-height: 34px;
    padding: 0 12px;
    font-size: 12.5px;
    border-radius: var(--radius-sm);
  }
  /* Primary check-off buttons share one row on narrow screens; the location editor drops below. */
  @media (max-width: 40rem) {
    /* Greyed-out history actions would only push the first spool off the screen. */
    .tools :global(.button:disabled),
    .actions.tools:not(:has(:global(:enabled))) {
      display: none;
    }
    /* Keep the check-off buttons above the bottom navigation on the first screen. */
    .counts {
      margin-top: 12px;
    }
    .views {
      margin-top: 10px;
    }
    .status:empty {
      margin: 0;
    }
    /* Six filters scroll sideways instead of stacking three rows above the spools. */
    .views.filters {
      flex-wrap: nowrap;
      width: auto;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: thin;
      padding-block: 3px;
    }
    /* A long spool name wraps beside its swatch, not below it. */
    .list .name {
      flex: 1 1 calc(100% - 40px);
    }
    .filters :global(.button) {
      flex: none;
    }
    .actions.decisions {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: stretch;
    }
    .actions.decisions :global(.button) {
      padding-inline: 8px;
      overflow-wrap: anywhere;
    }
    .actions.decisions :global(.button:nth-child(4)) {
      grid-column: 1 / -1;
    }
  }
</style>
