<script lang="ts">
  import type { ColorFamily } from "@spoolsync/core/core/color";
  import { spoolName } from "@spoolsync/core/core/spool-name";
  import {
    ARRANGE_GROUPINGS,
    ARRANGE_PRESETS,
    countColorFamilies,
    countMaterialFamilies,
    ARRANGE_SORT_KEYS,
    DEFAULT_ARRANGE_CONFIG,
    estimatedFilamentMeters,
    formatShelfLabelsHtml,
    formatSpoolStickersHtml,
    isHighlighted,
    isLowOnShelf,
    matchArrangePreset,
    materialFamily,
    organizeShelves,
    shelfStats,
    spoolFillPercent,
    storageTypes,
    type ArrangeConfig,
    type ArrangeGrouping,
    type ArrangeSortKey,
    type ArrangeStrategy,
    type OrganizeCard,
    type OrganizeState,
    type OrganizeStatus,
    type StorageType,
  } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";
  import { diagonalSwatch } from "../inventory/inventory-table";
  import OrganizeStorageSetup from "./OrganizeStorageSetup.svelte";

  let {
    cards,
    progress,
    matches,
    onMove,
    onSwap,
    onDecide,
    onDecideBatch,
    onAddStorage,
    onRemoveStorage,
    onRenameStorage,
    onEmptyStorage,
    onDuplicateStorage,
    onMoveUnit,
    onSaveType,
    onRemoveType,
    onTemplate,
    onArrange,
    onUpdateArrangeConfig,
    onToggleLock,
    onToggleLockTier,
    onUpdateDryMaterials,
    tigertagRacksCount = 0,
    onImportTigertagRacks,
  }: {
    cards: readonly OrganizeCard[];
    progress: OrganizeState;
    /** Spools matching the search; the others are dimmed. Null when not searching. */
    matches: ReadonlySet<string> | null;
    onMove: (key: string, location: string) => void;
    onSwap: (first: OrganizeCard, second: OrganizeCard) => void;
    onDecide: (card: OrganizeCard, status: OrganizeStatus) => void;
    onDecideBatch: (cards: readonly OrganizeCard[], status: OrganizeStatus) => void;
    onAddStorage: (name: string, type: StorageType) => boolean;
    onRemoveStorage: (unit: string) => void;
    onRenameStorage?: (oldName: string, newName: string) => boolean;
    onEmptyStorage: (unit: string) => void;
    onDuplicateStorage?: (unit: string) => void;
    onMoveUnit?: (unit: string, direction: -1 | 1) => void;
    onSaveType: (type: StorageType) => boolean;
    onRemoveType: (name: string) => void;
    onTemplate: (id: string) => void;
    onArrange: (options: {
      skipEmpty: boolean;
      keepPlaced: boolean;
      grouping: ArrangeGrouping;
      sortBy: readonly ArrangeSortKey[];
      neutralsBack: boolean;
      smallSpoolsToBins: boolean;
    }) => void;
    onUpdateArrangeConfig?: (config: ArrangeConfig) => void;
    onToggleLock?: (location: string) => void;
    onToggleLockTier?: (locations: readonly string[]) => void;
    onUpdateDryMaterials?: (materials: string[]) => void;
    tigertagRacksCount?: number;
    onImportTigertagRacks?: () => void;
  } = $props();

  let selectedKey = $state<string | null>(null);
  let skipEmpty = $state(false);
  let keepPlaced = $state(true);

  const GROUPING_LABELS = {
    "material-finish": "app.org.grouping.materialFinish",
    "base-material": "app.org.grouping.baseMaterial",
    "exact-material": "app.org.grouping.exactMaterial",
    brand: "app.org.grouping.brand",
    none: "app.org.grouping.none",
  } as const;
  const SORT_KEY_LABELS = {
    "material-popular": "app.org.sortKey.materialPopular",
    "material-az": "app.org.sortKey.materialAz",
    color: "app.org.sortKey.color",
    brand: "app.org.sortKey.brand",
    "weight-asc": "app.org.sortKey.weightAsc",
    "weight-desc": "app.org.sortKey.weightDesc",
  } as const;

  const arrangeConfig = $derived<ArrangeConfig>(progress.arrangeConfig ?? DEFAULT_ARRANGE_CONFIG);
  const activePreset = $derived(matchArrangePreset(arrangeConfig));

  /** Saves the arrange choices with some of them changed. */
  function updateConfig(change: Partial<ArrangeConfig>): void {
    const next = { ...arrangeConfig, ...change };
    onUpdateArrangeConfig?.({ ...next, sortBy: [...next.sortBy] });
  }

  function choosePreset(value: string): void {
    const preset = ARRANGE_PRESETS[value as ArrangeStrategy];
    if (preset) updateConfig({ grouping: preset.grouping, sortBy: preset.sortBy });
  }

  function setSortKey(index: number, key: ArrangeSortKey): void {
    const sortBy = [...arrangeConfig.sortBy];
    while (sortBy.length <= index) sortBy.push("color");
    sortBy[index] = key;
    updateConfig({ sortBy });
  }
  let highlightMaterial = $state<string | null>(null);
  let highlightColor = $state<ColorFamily | null>(null);
  let highlightLow = $state(false);
  let detailedTiles = $state(false);
  let renamingUnit = $state<string | null>(null);
  let renameDraft = $state("");

  const FAMILY_HEX: Record<ColorFamily, string> = {
    Red: "#E03C31",
    Orange: "#F58231",
    Yellow: "#F7D02C",
    Green: "#3CB44B",
    Teal: "#42D4F4",
    Blue: "#4363D8",
    Purple: "#911EB4",
    Pink: "#F032E6",
    Brown: "#9A6324",
    Black: "#1F2328",
    Gray: "#8C959F",
    White: "#F6F8FA",
  };

  const shelves = $derived(
    organizeShelves(cards, progress.layout, progress.lockedSlots, progress.unitOrder),
  );
  const stats = $derived(shelfStats(shelves, cards));
  const unplaced = $derived(cards.filter((card) => !card.target));
  const selected = $derived(cards.find((card) => card.key === selectedKey));

  const materialChips = $derived(countMaterialFamilies(cards));
  const colorChips = $derived.by(() => {
    const counts = countColorFamilies(cards);
    return (Object.keys(FAMILY_HEX) as ColorFamily[])
      .filter((family) => counts.has(family))
      .map((family) => [family, counts.get(family)!] as const);
  });
  const lowCount = $derived(cards.filter(isLowOnShelf).length);

  const isDimmed = (card: OrganizeCard): boolean =>
    !isHighlighted(card, {
      matches,
      material: highlightMaterial,
      color: highlightColor,
      low: highlightLow,
    });
  const unitMaterials = (unitCards: readonly OrganizeCard[]) =>
    countMaterialFamilies(unitCards).slice(0, 4);

  function startRename(unit: string): void {
    renamingUnit = unit;
    renameDraft = unit;
  }

  function submitRename(event: SubmitEvent): void {
    event.preventDefault();
    if (!renamingUnit || !onRenameStorage) return;
    if (onRenameStorage(renamingUnit, renameDraft)) renamingUnit = null;
  }

  const title = ({ spool }: OrganizeCard): string => spoolName(spool) || tr("app.org.unnamed");

  function move(key: string, location: string): void {
    selectedKey = null;
    if (cards.find((card) => card.key === key)?.target !== location) onMove(key, location);
  }

  function swap(first: OrganizeCard, second: OrganizeCard): void {
    selectedKey = null;
    onSwap(first, second);
  }

  function chipTitle(card: OrganizeCard): string {
    const base = `${title(card)} #${card.spool.sourceId}`;
    const grams = card.spool.remainingWeight;
    const meters = estimatedFilamentMeters(card.spool);
    if (grams == null) return base;
    return meters != null
      ? `${base} · ${grams} g (${tr("app.org.metersLeft", { meters })})`
      : `${base} · ${grams} g`;
  }

  function drop(event: DragEvent, location: string, locked = false): void {
    event.preventDefault();
    if (locked) return;
    const key = event.dataTransfer?.getData("text/plain");
    if (key && cards.some((card) => card.key === key)) move(key, location);
  }

  function openPrintable(filename: string, html: string): void {
    const popup = window.open("", "_blank");
    if (popup) {
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
      // The page's inline `onclick` is blocked by the app's content security policy, which a
      // popup inherits, so the button is wired from here.
      popup.document.querySelector(".print-btn")?.addEventListener("click", () => popup.print());
      popup.focus();
      return;
    }
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const printLabels = (): void =>
    openPrintable("spoolsync-shelf-labels.html", formatShelfLabelsHtml(shelves, cards));
  const printStickers = (): void =>
    openPrintable("spoolsync-spool-stickers.html", formatSpoolStickersHtml(cards));
</script>

{#snippet chip(card: OrganizeCard)}
  {@const pct = spoolFillPercent(card.spool)}
  <div class="spool-wrap">
    <ToggleRoot
      class="spool"
      draggable="true"
      data-status={card.status}
      data-depleted={pct === 0 ? "true" : undefined}
      pressed={selectedKey === card.key}
      aria-label={chipTitle(card)}
      title={chipTitle(card)}
      style={isDimmed(card) ? "opacity: 0.15;" : undefined}
      ondragstart={(event: DragEvent) => event.dataTransfer?.setData("text/plain", card.key)}
      onPressedChange={() => (selectedKey = selectedKey === card.key ? null : card.key)}
    >
      {#if pct === 0}
        <span
          class="spool-fill spool-fill--depleted"
          style={`background: ${diagonalSwatch(card.spool.colors)};`}
        ></span>
        <span class="spool-empty-tag" aria-hidden="true">0g</span>
      {:else}
        <span
          class="spool-fill"
          style={`height: ${pct ?? 100}%; background: ${diagonalSwatch(card.spool.colors)};`}
        ></span>
      {/if}
    </ToggleRoot>
    {#if detailedTiles}
      <span class="spool-caption" style={isDimmed(card) ? "opacity: 0.25;" : undefined}>
        {materialFamily(card) || "—"}
        {#if card.spool.remainingWeight != null}· {card.spool.remainingWeight}g{/if}
      </span>
    {/if}
  </div>
{/snippet}

{#snippet cell(location: string, label: string, items: readonly OrganizeCard[], locked = false)}
  <div
    class="slot"
    role="group"
    aria-label={location || tr("app.org.noLocation")}
    data-crowded={label && items.length > 1 ? "true" : undefined}
    data-locked={locked ? "true" : undefined}
    ondragover={(event) => {
      if (!locked) event.preventDefault();
    }}
    ondrop={(event) => drop(event, location, locked)}
  >
    <span class="slot-label">
      {label}
      {#if label && onToggleLock && (locked || items.length === 0)}
        <button
          type="button"
          class="slot-lock"
          aria-label={
            locked
              ? tr("app.org.unlockSlotAria", { location })
              : tr("app.org.lockSlotAria", { location })
          }
          title={locked ? tr("app.org.unlockSlot") : tr("app.org.lockSlot")}
          onclick={() => onToggleLock(location)}
        >
          {locked ? "🔒" : "🔓"}
        </button>
      {/if}
    </span>
    <div class="spools">{#each items as card (card.key)}{@render chip(card)}{/each}</div>
    {#if selected && !locked && selected.target !== location}
      <ButtonRoot
        class="move"
        aria-label={tr("app.org.moveHereAria", { location: location || tr("app.org.noLocation") })}
        onclick={() => selected && move(selected.key, location)}
      >
        {tr("app.org.moveHere")}
      </ButtonRoot>
      {#if label && items.length === 1 && items[0]!.key !== selected.key}
        <ButtonRoot
          class="move"
          aria-label={tr("app.org.swapAria", {
            name: `${title(items[0]!)} #${items[0]!.spool.sourceId}`,
          })}
          onclick={() => selected && swap(selected, items[0]!)}
        >
          {tr("app.org.swap")}
        </ButtonRoot>
      {/if}
    {/if}
  </div>
{/snippet}

<p class="page-description">{tr("app.org.mapIntro")}</p>

{#if stats.totalSlots > 0 || stats.depletedCount > 0}
  <div class="rack-stats" aria-label={tr("app.org.rackStatsLabel")}>
    {#if stats.totalSlots > 0}
      <span class="rack-stat">
        <strong>{stats.filledSlots} / {stats.usableSlots}</strong>
        <span>{tr("app.org.slotsFilled", { percent: stats.fillPercent })}</span>
        <span class="rack-bar" aria-hidden="true">
          <span class="rack-bar-fill" style={`width: ${stats.fillPercent}%;`}></span>
        </span>
      </span>
      <span class="rack-stat">{tr("app.org.slotsFree", { count: stats.freeSlots })}</span>
    {/if}
    {#if stats.lockedSlots > 0}
      <span class="rack-stat">{tr("app.org.slotsLocked", { count: stats.lockedSlots })}</span>
    {/if}
    {#if stats.depletedCount > 0}
      <span class="rack-stat rack-stat--warn">
        {tr("app.org.depletedCount", { count: stats.depletedCount })}
      </span>
    {/if}
  </div>
{/if}

{#if materialChips.length > 1 || colorChips.length > 1 || lowCount > 0 || cards.length > 0}
  <div class="rack-filters" role="group" aria-label={tr("app.org.highlightLabel")}>
    {#each materialChips as [mat, count] (mat)}
      <button
        type="button"
        class="rack-chip"
        aria-pressed={highlightMaterial === mat}
        onclick={() => (highlightMaterial = highlightMaterial === mat ? null : mat)}
      >
        {mat} · {count}
      </button>
    {/each}
    {#each colorChips as [fam, count] (fam)}
      <button
        type="button"
        class="rack-chip rack-chip--color"
        aria-pressed={highlightColor === fam}
        title={`${fam} (${count})`}
        onclick={() => (highlightColor = highlightColor === fam ? null : fam)}
      >
        <span class="rack-dot" style={`background: ${FAMILY_HEX[fam]};`} aria-hidden="true"></span>
        {count}
      </button>
    {/each}
    {#if lowCount > 0}
      <button
        type="button"
        class="rack-chip"
        aria-pressed={highlightLow}
        onclick={() => (highlightLow = !highlightLow)}
      >
        {tr("app.org.lowChip", { count: lowCount })}
      </button>
    {/if}
    {#if cards.length > 0}
      <button
        type="button"
        class="rack-chip"
        aria-pressed={detailedTiles}
        onclick={() => (detailedTiles = !detailedTiles)}
      >
        {tr("app.org.showLabels")}
      </button>
    {/if}
  </div>
{/if}

{#if selected}
  {@const meters = estimatedFilamentMeters(selected.spool)}
  <div class="selected" role="status">
    <span
      class="selected-swatch"
      style={`background: ${diagonalSwatch(selected.spool.colors)};`}
      aria-hidden="true"
    ></span>
    <strong>{title(selected)} #{selected.spool.sourceId}</strong>
    <span>{selected.target || tr("app.org.noLocation")}</span>
    {#if selected.spool.remainingWeight != null}
      <span>
        {tr("app.org.left", { grams: selected.spool.remainingWeight })}{#if meters != null}
          · {tr("app.org.metersLeft", { meters })}
        {/if}
      </span>
    {/if}
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "placed")}>
      {tr("app.org.inPlace")}
    </ButtonRoot>
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "missing")}>
      {tr("app.org.notAvailable")}
    </ButtonRoot>
    {#if selected.target}
      <ButtonRoot class="button secondary" onclick={() => selected && move(selected.key, "")}>
        {tr("app.org.unplace")}
      </ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary" onclick={() => (selectedKey = null)}>
      {tr("app.org.close")}
    </ButtonRoot>
  </div>
{/if}

<div class="shelves-board">
  {#if unplaced.length || selected}
    <section class="shelf shelf--full" aria-label={tr("app.org.noLocation")}>
      <h3>{tr("app.org.noLocationCount", { count: unplaced.length })}</h3>
      {@render cell("", "", unplaced)}
    </section>
  {/if}

  {#each shelves as shelf, shelfIndex (shelf.unit)}
    {@const unitCards = shelf.tiers.flatMap((tier) => tier.slots.flatMap((slot) => slot.cards))}
    {@const unitStats = shelfStats([shelf], unitCards)}
    {@const unitMats = unitMaterials(unitCards)}
    {@const unitPending = unitCards.filter((card) => card.status === "pending")}
    <section class="shelf" aria-label={shelf.unit}>
      <header>
        {#if renamingUnit === shelf.unit}
          <form class="rename-form" onsubmit={submitRename}>
            <input
              type="text"
              bind:value={renameDraft}
              aria-label={tr("app.org.storageName")}
              required
            />
            <ButtonRoot type="submit" class="move">{tr("app.org.save")}</ButtonRoot>
            <ButtonRoot type="button" class="move" onclick={() => (renamingUnit = null)}>
              {tr("app.org.close")}
            </ButtonRoot>
          </form>
        {:else}
          <h3>{shelf.unit}</h3>
        {/if}
        {#if progress.unitTypes[shelf.unit]}
          <span class="tier-label">{progress.unitTypes[shelf.unit]}</span>
        {:else}
          <span class="tier-label">{tr("app.org.unmappedUnit")}</span>
        {/if}
        {#if unitStats.usableSlots > 0}
          <span class="tier-label">{unitStats.filledSlots} / {unitStats.usableSlots}</span>
        {:else if unitCards.length}
          <span class="tier-label">{tr("app.org.unitSpools", { count: unitCards.length })}</span>
        {/if}
        {#each unitMats as [mat, count] (mat)}
          <span class="unit-mat">{mat} {count}</span>
        {/each}
        <div class="unit-actions">
          {#if unitPending.length}
            <ButtonRoot class="move" onclick={() => onDecideBatch(unitPending, "placed")}>
              {tr("app.org.markUnitPlaced", { count: unitPending.length })}
            </ButtonRoot>
          {/if}
          {#if
            onRenameStorage &&
            renamingUnit !== shelf.unit &&
            Object.hasOwn(progress.layout, shelf.unit)
          }
            <ButtonRoot class="move" onclick={() => startRename(shelf.unit)}>
              {tr("app.org.rename")}
            </ButtonRoot>
          {/if}
          {#if onDuplicateStorage && Object.hasOwn(progress.layout, shelf.unit)}
            <ButtonRoot class="move" onclick={() => onDuplicateStorage(shelf.unit)}>
              {tr("app.org.duplicateUnit")}
            </ButtonRoot>
          {/if}
          {#if onMoveUnit && shelves.length > 1}
            {#if shelfIndex > 0}
              <ButtonRoot
                class="move"
                aria-label={tr("app.org.moveUnitLeft", { name: shelf.unit })}
                onclick={() => onMoveUnit(shelf.unit, -1)}
              >
                ←
              </ButtonRoot>
            {/if}
            {#if shelfIndex < shelves.length - 1}
              <ButtonRoot
                class="move"
                aria-label={tr("app.org.moveUnitRight", { name: shelf.unit })}
                onclick={() => onMoveUnit(shelf.unit, 1)}
              >
                →
              </ButtonRoot>
            {/if}
          {/if}
          {#if unitCards.length}
            <ButtonRoot class="move" onclick={() => onEmptyStorage(shelf.unit)}>
              {tr("app.org.emptyShelf")}
            </ButtonRoot>
          {:else}
            <ButtonRoot
              class="move"
              aria-label={tr("app.org.removeAria", { name: shelf.unit })}
              onclick={() => onRemoveStorage(shelf.unit)}
            >
              {tr("app.org.remove")}
            </ButtonRoot>
          {/if}
        </div>
      </header>
      {#each shelf.tiers as tier (tier.tier)}
        {@const tierFilled = tier.slots.filter(
          (s) => s.slot > 0 && !s.outsideLayout && s.cards.length > 0,
        ).length}
        {@const tierUsable = tier.slots.filter(
          (s) => s.slot > 0 && !s.outsideLayout && !(s.locked && s.cards.length === 0),
        ).length}
        {@const tierPending = tier.slots
          .flatMap((s) => s.cards)
          .filter((c) => c.status === "pending")}
        {@const tierToggleable = tier.slots.filter(
          (s) => s.slot > 0 && !s.outsideLayout && (s.locked || s.cards.length === 0),
        )}
        {@const tierAllLocked = tierToggleable.length > 0 && tierToggleable.every((s) => s.locked)}
        <div class="tier">
          <div class="tier-head">
            <span class="tier-label">
              {tier.tier}{#if tier.capacity}
                {tier.tier ? " · " : ""}{tr("app.org.ofCapacity", {
                  count: tier.slots[0]!.cards.length,
                  capacity: tier.capacity,
                })}
              {:else if tierUsable > 0}
                {" · "}{tierFilled} / {tierUsable}
              {/if}
            </span>
            {#if tierPending.length}
              <ButtonRoot class="move" onclick={() => onDecideBatch(tierPending, "placed")}>
                {tr("app.org.markTierPlaced", { count: tierPending.length })}
              </ButtonRoot>
            {/if}
            {#if onToggleLockTier && tierToggleable.length}
              <ButtonRoot
                class="move"
                onclick={() => onToggleLockTier(tierToggleable.map((s) => s.location))}
              >
                {tierAllLocked ? tr("app.org.unlockTier") : tr("app.org.lockTier")}
              </ButtonRoot>
            {/if}
          </div>
          <div class="slots">
            {#each tier.slots as slot (slot.slot)}
              {@render cell(
                slot.location,
                slot.slot ? String(slot.slot) : "",
                slot.cards,
                Boolean(slot.locked),
              )}
            {/each}
          </div>
        </div>
      {/each}
    </section>
  {/each}
</div>

<p class="arrange">
  <ButtonRoot
    class="button secondary"
    onclick={() =>
      onArrange({
        skipEmpty,
        keepPlaced,
        grouping: arrangeConfig.grouping,
        sortBy: arrangeConfig.sortBy,
        neutralsBack: Boolean(arrangeConfig.neutralsBack),
        smallSpoolsToBins: Boolean(arrangeConfig.smallSpoolsToBins),
      })
    }
  >
    {tr("app.org.arrange")}
  </ButtonRoot>
  <label class="arrange-opt">
    <span>{tr("app.org.arrangeStrategy")}</span>
    <select
      class="arrange-select"
      value={activePreset}
      aria-label={tr("app.org.arrangeStrategy")}
      onchange={(event) => choosePreset(event.currentTarget.value)}
    >
      <option value="material-color">{tr("app.org.strategy.materialColor")}</option>
      <option value="material-az">{tr("app.org.strategy.materialAz")}</option>
      <option value="color-material">{tr("app.org.strategy.colorMaterial")}</option>
      <option value="brand-material">{tr("app.org.strategy.brandMaterial")}</option>
      <option value="weight-asc">{tr("app.org.strategy.weightAsc")}</option>
      <option value="weight-desc">{tr("app.org.strategy.weightDesc")}</option>
      {#if activePreset === "custom"}
        <option value="custom">{tr("app.org.strategy.custom")}</option>
      {/if}
    </select>
  </label>
  <label class="arrange-opt">
    <input type="checkbox" bind:checked={keepPlaced} />
    {tr("app.org.keepPlaced")}
  </label>
  <label class="arrange-opt">
    <input
      type="checkbox"
      checked={Boolean(arrangeConfig.neutralsBack)}
      onchange={(event) => updateConfig({ neutralsBack: event.currentTarget.checked })}
    />
    {tr("app.org.neutralsBack")}
  </label>
  <label class="arrange-opt">
    <input
      type="checkbox"
      checked={Boolean(arrangeConfig.smallSpoolsToBins)}
      onchange={(event) => updateConfig({ smallSpoolsToBins: event.currentTarget.checked })}
    />
    {tr("app.org.smallSpoolsToBins")}
  </label>
  {#if stats.depletedCount > 0}
    <label class="arrange-opt">
      <input type="checkbox" bind:checked={skipEmpty} />
      {tr("app.org.skipEmpty")}
    </label>
  {/if}
  {#if shelves.length > 0}
    <ButtonRoot class="button secondary" onclick={printLabels}>
      {tr("app.org.printLabels")}
    </ButtonRoot>
  {/if}
  {#if cards.length > 0}
    <ButtonRoot class="button secondary" onclick={printStickers}>
      {tr("app.org.printStickers")}
    </ButtonRoot>
  {/if}
  {#if tigertagRacksCount > 0 && onImportTigertagRacks}
    <ButtonRoot class="button secondary" onclick={onImportTigertagRacks}>
      {tr("app.org.importTigertagRacks", { count: tigertagRacksCount })}
    </ButtonRoot>
  {/if}
  {tr("app.org.arrangeHint")}
</p>

<Collapsible.Root class="arrange-custom">
  <Collapsible.Trigger class="arrange-custom-trigger">
    {tr("app.org.customRules")}
  </Collapsible.Trigger>
  <Collapsible.Panel>
    <div class="arrange-custom-grid">
      <label class="arrange-opt">
        <span>{tr("app.org.groupRowsBy")}</span>
        <select
          class="arrange-select"
          value={arrangeConfig.grouping}
          onchange={(event) =>
            updateConfig({ grouping: event.currentTarget.value as ArrangeGrouping })
          }
        >
          {#each ARRANGE_GROUPINGS as group (group)}
            <option value={group}>{tr(GROUPING_LABELS[group])}</option>
          {/each}
        </select>
      </label>
      <label class="arrange-opt">
        <span>{tr("app.org.sort1")}</span>
        <select
          class="arrange-select"
          value={arrangeConfig.sortBy[0] ?? "material-popular"}
          onchange={(event) => setSortKey(0, event.currentTarget.value as ArrangeSortKey)}
        >
          {#each ARRANGE_SORT_KEYS as key (key)}
            <option value={key}>{tr(SORT_KEY_LABELS[key])}</option>
          {/each}
        </select>
      </label>
      <label class="arrange-opt">
        <span>{tr("app.org.sort2")}</span>
        <select
          class="arrange-select"
          value={arrangeConfig.sortBy[1] ?? "color"}
          onchange={(event) => setSortKey(1, event.currentTarget.value as ArrangeSortKey)}
        >
          {#each ARRANGE_SORT_KEYS as key (key)}
            <option value={key}>{tr(SORT_KEY_LABELS[key])}</option>
          {/each}
        </select>
      </label>
      <label class="arrange-opt">
        <span>{tr("app.org.sort3")}</span>
        <select
          class="arrange-select"
          value={arrangeConfig.sortBy[2] ?? "brand"}
          onchange={(event) => setSortKey(2, event.currentTarget.value as ArrangeSortKey)}
        >
          {#each ARRANGE_SORT_KEYS as key (key)}
            <option value={key}>{tr(SORT_KEY_LABELS[key])}</option>
          {/each}
        </select>
      </label>
    </div>
  </Collapsible.Panel>
</Collapsible.Root>

<OrganizeStorageSetup
  types={storageTypes(progress)}
  custom={progress.types}
  units={shelves.map((shelf) => shelf.unit)}
  dryMaterials={progress.dryMaterials ?? []}
  {onAddStorage}
  {onSaveType}
  {onRemoveType}
  {onTemplate}
  {onUpdateDryMaterials}
/>

<style>
  .arrange {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    margin-top: 18px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-subtle);
    font-size: 12.5px;
    color: var(--muted);
  }
  .arrange-opt {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 550;
    color: var(--ink);
    cursor: pointer;
  }
  .arrange-opt input[type="checkbox"] {
    accent-color: var(--primary);
  }
  :global(.arrange-custom) {
    margin-top: 10px;
    font-size: 12.5px;
  }
  :global(.arrange-custom-trigger) {
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    padding: 4px 8px;
    margin-inline-start: -8px;
    text-align: start;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.arrange-custom-trigger:hover) {
    background: var(--accent-soft);
  }
  :global(.arrange-custom-trigger:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .arrange-custom-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
    margin-top: 8px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .arrange-select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .arrange-opt input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .arrange-select {
    max-inline-size: 100%;
    min-height: 34px;
    padding-block: 4px;
    padding-inline-start: 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font-size: 12.5px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .arrange-select:hover:not(:focus) {
    border-color: color-mix(in oklab, var(--ink) 35%, var(--line-strong));
  }
  .rack-stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-top: 12px;
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .rack-stat {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .rack-stat strong {
    color: var(--ink);
    font-weight: 700;
  }
  .rack-stat--warn {
    color: var(--danger);
    font-weight: 650;
  }
  .rack-bar {
    width: 68px;
    height: 7px;
    border-radius: 999px;
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .rack-bar-fill {
    display: block;
    height: 100%;
    background: var(--primary);
    border-radius: 999px;
    transition: width 220ms var(--ease-out);
  }
  .rack-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .rack-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .rack-chip:hover {
    border-color: var(--line-strong);
    color: var(--ink);
  }
  .rack-chip:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .rack-chip[aria-pressed="true"] {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
    font-weight: 680;
  }
  .rack-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid color-mix(in oklab, var(--ink) 22%, transparent);
    flex-shrink: 0;
  }
  .spool-wrap {
    display: grid;
    justify-items: center;
    gap: 3px;
  }
  .spool-caption {
    font-size: 10.5px;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    white-space: nowrap;
  }
  .shelves-board {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 16px;
    margin-top: 16px;
  }
  .shelf {
    flex: 0 1 auto;
    min-width: min(272px, 100%);
    max-width: 100%;
    padding: 14px 16px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-sm);
  }
  .shelf--full {
    flex: 1 0 100%;
    background: var(--surface-subtle);
  }
  .shelf header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    padding-bottom: 10px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }
  .shelf h3 {
    margin: 0;
    font-size: 14.5px;
    font-weight: 720;
    letter-spacing: -0.015em;
    overflow-wrap: anywhere;
    min-inline-size: 0;
  }
  .unit-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    flex: 1 1 100%;
    margin-block-start: 2px;
  }
  @media (pointer: coarse) {
    :global(.move) {
      min-block-size: 30px;
      padding-inline: 9px;
    }
  }
  .unit-mat {
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .rename-form {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    max-inline-size: 100%;
  }
  .rename-form input {
    inline-size: 12rem;
    max-inline-size: 100%;
    min-height: 30px;
    padding: 2px 8px;
    border: 1px solid var(--primary);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font-size: 13px;
  }
  .rename-form input:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .selected-swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1px solid color-mix(in oklab, var(--ink) 24%, transparent);
    flex-shrink: 0;
    box-shadow: var(--shadow-xs);
  }
  .tier {
    display: grid;
    gap: 6px;
    padding-block: 8px;
    border-bottom: 3px solid color-mix(in oklab, var(--line-strong) 80%, transparent);
  }
  .tier:last-child {
    border-bottom: 0;
    padding-bottom: 2px;
  }
  .tier-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .tier-label {
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .slots {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: inline proximity;
    scrollbar-gutter: stable;
    padding: 3px 2px 5px;
  }
  .slot {
    display: grid;
    align-content: start;
    justify-items: center;
    gap: 5px;
    min-width: 48px;
    min-height: 64px;
    padding: 5px 4px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    scroll-snap-align: start;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .slot:has(.spool) {
    border-style: solid;
    border-color: var(--line);
    background: var(--paper);
    box-shadow: inset 0 1px 0 color-mix(in oklab, var(--paper) 60%, transparent);
  }
  .slot:focus-within {
    border-style: solid;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .slot[data-crowded="true"] {
    border-color: color-mix(in oklab, var(--danger) 70%, var(--line));
    border-style: solid;
    background: color-mix(in oklab, var(--danger) 6%, var(--paper));
  }
  .slot[data-locked="true"] {
    background: repeating-linear-gradient(
      -45deg,
      var(--surface-sunken),
      var(--surface-sunken) 4px,
      color-mix(in oklab, var(--line) 45%, var(--surface-sunken)) 4px,
      color-mix(in oklab, var(--line) 45%, var(--surface-sunken)) 8px
    );
    border-style: solid;
    border-color: var(--line);
    opacity: 0.78;
  }
  .slot-label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .slot-lock {
    border: 0;
    padding: 2px;
    background: none;
    font-size: 11px;
    line-height: 1;
    cursor: pointer;
    opacity: 0.72;
    border-radius: 4px;
    transition: opacity 140ms var(--ease-out);
  }
  .slot-lock:hover,
  .slot-lock:focus-visible {
    opacity: 1;
  }
  .slot-lock:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .spools {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
  }
  :global(.spool) {
    position: relative;
    overflow: hidden;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1.5px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: var(--surface-sunken);
    box-shadow: var(--shadow-xs);
    cursor: grab;
    transition:
      opacity 150ms var(--ease-out),
      transform 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.spool:hover) {
      transform: translateY(-2px);
      box-shadow: var(--shadow-sm);
    }
  }
  :global(.spool:active) {
    cursor: grabbing;
  }
  .spool-fill {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    pointer-events: none;
    transition: height 200ms var(--ease-out);
  }
  .spool-fill--depleted {
    height: 4px;
  }
  .spool-empty-tag {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: 10.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    pointer-events: none;
  }
  :global(.spool[data-status="placed"]) {
    border-color: var(--success);
    border-width: 2.5px;
  }
  :global(.spool[data-status="missing"]) {
    border-color: var(--danger);
    border-width: 2.5px;
    border-style: dashed;
  }
  :global(.spool[aria-pressed="true"]) {
    outline: none;
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-sm);
    transform: translateY(-1px);
  }
  :global(.spool:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  :global(.move) {
    padding: 3px 8px;
    border: 1px solid color-mix(in oklab, var(--primary) 50%, var(--line));
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--accent-text);
    font-size: 11px;
    font-weight: 650;
    cursor: pointer;
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  :global(.move:hover) {
    border-color: var(--primary);
    background: var(--accent-soft);
  }
  :global(.move:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .selected strong {
    overflow-wrap: anywhere;
    min-inline-size: 0;
  }
  .selected {
    position: sticky;
    top: 66px;
    z-index: 12;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 14px;
    padding: 12px 14px;
    border: 1px solid color-mix(in oklab, var(--primary) 42%, var(--line));
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--paper) 94%, transparent);
    backdrop-filter: blur(12px) saturate(140%);
    box-shadow: var(--shadow-md);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
</style>
