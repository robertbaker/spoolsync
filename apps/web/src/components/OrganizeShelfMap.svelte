<script lang="ts">
  import { tr } from "../lib/i18n";
  import { colorFamily, type ColorFamily } from "@spoolsync/core/core/color";
  import {
    ARRANGE_GROUPINGS,
    ARRANGE_PRESETS,
    ARRANGE_SORT_KEYS,
    DEFAULT_ARRANGE_CONFIG,
    estimatedFilamentMeters,
    formatShelfLabelsHtml,
    formatSpoolStickersHtml,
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

  import OrganizeStorageSetup from "./OrganizeStorageSetup.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import { ToggleRoot } from "./starwind-primitives/toggle";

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
  const activePreset = $derived.by((): ArrangeStrategy | "custom" => {
    for (const [key, preset] of Object.entries(ARRANGE_PRESETS) as Array<[ArrangeStrategy, ArrangeConfig]>) {
      if (
        preset.grouping === arrangeConfig.grouping &&
        preset.sortBy.length === arrangeConfig.sortBy.length &&
        preset.sortBy.every((item, idx) => item === arrangeConfig.sortBy[idx])
      ) {
        return key;
      }
    }
    return "custom";
  });

  function choosePreset(value: string): void {
    if (value === "custom") return;
    const preset = ARRANGE_PRESETS[value as ArrangeStrategy];
    if (preset) {
      onUpdateArrangeConfig?.({
        grouping: preset.grouping,
        sortBy: [...preset.sortBy],
        neutralsBack: arrangeConfig.neutralsBack,
        smallSpoolsToBins: arrangeConfig.smallSpoolsToBins,
      });
    }
  }

  function setGrouping(grouping: ArrangeGrouping): void {
    onUpdateArrangeConfig?.({
      grouping,
      sortBy: [...arrangeConfig.sortBy],
      neutralsBack: arrangeConfig.neutralsBack,
      smallSpoolsToBins: arrangeConfig.smallSpoolsToBins,
    });
  }

  function setSortKey(index: number, key: ArrangeSortKey): void {
    const base = [...arrangeConfig.sortBy];
    while (base.length <= index) base.push("color");
    base[index] = key;
    onUpdateArrangeConfig?.({
      grouping: arrangeConfig.grouping,
      sortBy: base,
      neutralsBack: arrangeConfig.neutralsBack,
      smallSpoolsToBins: arrangeConfig.smallSpoolsToBins,
    });
  }

  function setNeutralsBack(neutralsBack: boolean): void {
    onUpdateArrangeConfig?.({
      grouping: arrangeConfig.grouping,
      sortBy: [...arrangeConfig.sortBy],
      neutralsBack,
      smallSpoolsToBins: arrangeConfig.smallSpoolsToBins,
    });
  }

  function setSmallSpoolsToBins(smallSpoolsToBins: boolean): void {
    onUpdateArrangeConfig?.({
      grouping: arrangeConfig.grouping,
      sortBy: [...arrangeConfig.sortBy],
      neutralsBack: arrangeConfig.neutralsBack,
      smallSpoolsToBins,
    });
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

  const materialFamily = (card: OrganizeCard): string =>
    /^[A-Z]+/.exec(card.spool.material?.trim().toUpperCase() ?? "")?.[0] ?? "";

  const materialChips = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const card of cards) {
      const fam = materialFamily(card);
      if (fam) counts.set(fam, (counts.get(fam) ?? 0) + 1);
    }
    return [...counts.entries()].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  });

  const colorChips = $derived.by(() => {
    const counts = new Map<ColorFamily, number>();
    for (const card of cards) {
      const hex = card.spool.colors[0];
      if (!hex) continue;
      const fam = colorFamily(hex);
      counts.set(fam, (counts.get(fam) ?? 0) + 1);
    }
    return (Object.keys(FAMILY_HEX) as ColorFamily[])
      .filter((fam) => counts.has(fam))
      .map((fam) => [fam, counts.get(fam)!] as const);
  });

  const lowCount = $derived(
    cards.filter(({ spool }) => spool.remainingWeight !== null && spool.remainingWeight > 0 && spool.remainingWeight <= 200).length,
  );

  function isDimmed(card: OrganizeCard): boolean {
    if (matches && !matches.has(card.key)) return true;
    if (highlightMaterial && materialFamily(card) !== highlightMaterial) return true;
    if (highlightColor) {
      const hex = card.spool.colors[0];
      if (!hex || colorFamily(hex) !== highlightColor) return true;
    }
    if (
      highlightLow &&
      (card.spool.remainingWeight === null ||
        card.spool.remainingWeight <= 0 ||
        card.spool.remainingWeight > 200)
    )
      return true;
    return false;
  }

  function unitMaterials(unitCards: readonly OrganizeCard[]): Array<[string, number]> {
    const counts = new Map<string, number>();
    for (const card of unitCards) {
      const fam = materialFamily(card);
      if (fam) counts.set(fam, (counts.get(fam) ?? 0) + 1);
    }
    return [...counts.entries()].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4);
  }

  function startRename(unit: string): void {
    renamingUnit = unit;
    renameDraft = unit;
  }

  function submitRename(event: SubmitEvent): void {
    event.preventDefault();
    if (!renamingUnit || !onRenameStorage) return;
    if (onRenameStorage(renamingUnit, renameDraft)) renamingUnit = null;
  }

  function title({ spool }: OrganizeCard): string {
    return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || tr("app.org.unnamed");
  }

  function fill(colors: readonly string[]): string {
    if (colors.length > 1) return `linear-gradient(135deg, ${colors.map((c) => `#${c}`).join(", ")})`;
    return colors[0] ? `#${colors[0]}` : "var(--secondary)";
  }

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
    return meters != null ? `${base} · ${grams} g (${tr("app.org.metersLeft", { meters })})` : `${base} · ${grams} g`;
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
      popup.focus();
      return;
    }
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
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
        <span class="spool-fill spool-fill--depleted" style={`background: ${fill(card.spool.colors)};`}></span>
        <span class="spool-empty-tag" aria-hidden="true">0g</span>
      {:else}
        <span
          class="spool-fill"
          style={`height: ${pct ?? 100}%; background: ${fill(card.spool.colors)};`}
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
    ondragover={(event) => { if (!locked) event.preventDefault(); }}
    ondrop={(event) => drop(event, location, locked)}
  >
    <span class="slot-label">
      {label}
      {#if label && onToggleLock && (locked || items.length === 0)}
        <button
          type="button"
          class="slot-lock"
          aria-label={locked ? tr("app.org.unlockSlotAria", { location }) : tr("app.org.lockSlotAria", { location })}
          title={locked ? tr("app.org.unlockSlot") : tr("app.org.lockSlot")}
          onclick={() => onToggleLock(location)}
        >{locked ? "🔒" : "🔓"}</button>
      {/if}
    </span>
    <div class="spools">{#each items as card (card.key)}{@render chip(card)}{/each}</div>
    {#if selected && !locked && selected.target !== location}
      <ButtonRoot class="move" aria-label={tr("app.org.moveHereAria", { location: location || tr("app.org.noLocation") })}
        onclick={() => selected && move(selected.key, location)}>{tr("app.org.moveHere")}</ButtonRoot>
      {#if label && items.length === 1 && items[0]!.key !== selected.key}
        <ButtonRoot class="move" aria-label={tr("app.org.swapAria", { name: `${title(items[0]!)} #${items[0]!.spool.sourceId}` })}
          onclick={() => selected && swap(selected, items[0]!)}>{tr("app.org.swap")}</ButtonRoot>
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
      <span class="rack-stat rack-stat--warn">{tr("app.org.depletedCount", { count: stats.depletedCount })}</span>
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
      >{mat} · {count}</button>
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
      >{tr("app.org.lowChip", { count: lowCount })}</button>
    {/if}
    {#if cards.length > 0}
      <button
        type="button"
        class="rack-chip"
        aria-pressed={detailedTiles}
        onclick={() => (detailedTiles = !detailedTiles)}
      >{tr("app.org.showLabels")}</button>
    {/if}
  </div>
{/if}

{#if selected}
  {@const meters = estimatedFilamentMeters(selected.spool)}
  <div class="selected" role="status">
    <span class="selected-swatch" style={`background: ${fill(selected.spool.colors)};`} aria-hidden="true"></span>
    <strong>{title(selected)} #{selected.spool.sourceId}</strong>
    <span>{selected.target || tr("app.org.noLocation")}</span>
    {#if selected.spool.remainingWeight != null}
      <span>{tr("app.org.left", { grams: selected.spool.remainingWeight })}{#if meters != null} · {tr("app.org.metersLeft", { meters })}{/if}</span>
    {/if}
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "placed")}>{tr("app.org.inPlace")}</ButtonRoot>
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "missing")}>{tr("app.org.notAvailable")}</ButtonRoot>
    {#if selected.target}
      <ButtonRoot class="button secondary" onclick={() => selected && move(selected.key, "")}>{tr("app.org.unplace")}</ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary" onclick={() => (selectedKey = null)}>{tr("app.org.close")}</ButtonRoot>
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
          <input type="text" bind:value={renameDraft} aria-label={tr("app.org.storageName")} required />
          <ButtonRoot type="submit" class="move">{tr("app.org.save")}</ButtonRoot>
          <ButtonRoot type="button" class="move" onclick={() => (renamingUnit = null)}>{tr("app.org.close")}</ButtonRoot>
        </form>
      {:else}
        <h3>{shelf.unit}</h3>
      {/if}
      {#if progress.unitTypes[shelf.unit]}<span class="tier-label">{progress.unitTypes[shelf.unit]}</span>{:else}<span class="tier-label">{tr("app.org.unmappedUnit")}</span>{/if}
      {#if unitStats.usableSlots > 0}
        <span class="tier-label">{unitStats.filledSlots} / {unitStats.usableSlots}</span>
      {:else if unitCards.length}
        <span class="tier-label">{tr("app.org.unitSpools", { count: unitCards.length })}</span>
      {/if}
      {#each unitMats as [mat, count] (mat)}
        <span class="unit-mat">{mat} {count}</span>
      {/each}
      {#if unitPending.length}
        <ButtonRoot class="move" onclick={() => onDecideBatch(unitPending, "placed")}>{tr("app.org.markUnitPlaced", { count: unitPending.length })}</ButtonRoot>
      {/if}
      {#if onRenameStorage && renamingUnit !== shelf.unit && Object.hasOwn(progress.layout, shelf.unit)}
        <ButtonRoot class="move" onclick={() => startRename(shelf.unit)}>{tr("app.org.rename")}</ButtonRoot>
      {/if}
      {#if onDuplicateStorage && Object.hasOwn(progress.layout, shelf.unit)}
        <ButtonRoot class="move" onclick={() => onDuplicateStorage(shelf.unit)}>{tr("app.org.duplicateUnit")}</ButtonRoot>
      {/if}
      {#if onMoveUnit && shelves.length > 1}
        {#if shelfIndex > 0}
          <ButtonRoot class="move" aria-label={tr("app.org.moveUnitLeft", { name: shelf.unit })} onclick={() => onMoveUnit(shelf.unit, -1)}>←</ButtonRoot>
        {/if}
        {#if shelfIndex < shelves.length - 1}
          <ButtonRoot class="move" aria-label={tr("app.org.moveUnitRight", { name: shelf.unit })} onclick={() => onMoveUnit(shelf.unit, 1)}>→</ButtonRoot>
        {/if}
      {/if}
      {#if unitCards.length}
        <ButtonRoot class="move" onclick={() => onEmptyStorage(shelf.unit)}>{tr("app.org.emptyShelf")}</ButtonRoot>
      {:else}
        <ButtonRoot class="move" aria-label={tr("app.org.removeAria", { name: shelf.unit })} onclick={() => onRemoveStorage(shelf.unit)}>{tr("app.org.remove")}</ButtonRoot>
      {/if}
    </header>
    {#each shelf.tiers as tier (tier.tier)}
      {@const tierFilled = tier.slots.reduce((sum, s) => sum + (s.cards.length > 0 ? 1 : 0), 0)}
      {@const tierUsable = tier.slots.filter((s) => s.slot > 0 && !(s.locked && s.cards.length === 0)).length}
      {@const tierPending = tier.slots.flatMap((s) => s.cards).filter((c) => c.status === "pending")}
      {@const tierToggleable = tier.slots.filter((s) => s.slot > 0 && (s.locked || s.cards.length === 0))}
      {@const tierAllLocked = tierToggleable.length > 0 && tierToggleable.every((s) => s.locked)}
      <div class="tier">
        <div class="tier-head">
          <span class="tier-label">
            {tier.tier}{#if tier.capacity}{tier.tier ? " · " : ""}{tr("app.org.ofCapacity", { count: tier.slots[0]!.cards.length, capacity: tier.capacity })}{:else if tierUsable > 0} · {tierFilled} / {tierUsable}{/if}
          </span>
          {#if tierPending.length}
            <ButtonRoot class="move" onclick={() => onDecideBatch(tierPending, "placed")}>{tr("app.org.markTierPlaced", { count: tierPending.length })}</ButtonRoot>
          {/if}
          {#if onToggleLockTier && tierToggleable.length}
            <ButtonRoot class="move" onclick={() => onToggleLockTier(tierToggleable.map((s) => s.location))}>
              {tierAllLocked ? tr("app.org.unlockTier") : tr("app.org.lockTier")}
            </ButtonRoot>
          {/if}
        </div>
        <div class="slots">
          {#each tier.slots as slot (slot.slot)}
            {@render cell(slot.location, slot.slot ? String(slot.slot) : "", slot.cards, Boolean(slot.locked))}
          {/each}
        </div>
      </div>
    {/each}
  </section>
{/each}
</div>


<p class="arrange">
  <ButtonRoot class="button secondary" onclick={() => onArrange({ skipEmpty, keepPlaced, grouping: arrangeConfig.grouping, sortBy: arrangeConfig.sortBy, neutralsBack: Boolean(arrangeConfig.neutralsBack), smallSpoolsToBins: Boolean(arrangeConfig.smallSpoolsToBins) })}>{tr("app.org.arrange")}</ButtonRoot>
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
      onchange={(event) => setNeutralsBack(event.currentTarget.checked)}
    />
    {tr("app.org.neutralsBack")}
  </label>
  <label class="arrange-opt">
    <input
      type="checkbox"
      checked={Boolean(arrangeConfig.smallSpoolsToBins)}
      onchange={(event) => setSmallSpoolsToBins(event.currentTarget.checked)}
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
    <ButtonRoot class="button secondary" onclick={printLabels}>{tr("app.org.printLabels")}</ButtonRoot>
  {/if}
  {#if cards.length > 0}
    <ButtonRoot class="button secondary" onclick={printStickers}>{tr("app.org.printStickers")}</ButtonRoot>
  {/if}
  {#if tigertagRacksCount > 0 && onImportTigertagRacks}
    <ButtonRoot class="button secondary" onclick={onImportTigertagRacks}>
      {tr("app.org.importTigertagRacks", { count: tigertagRacksCount })}
    </ButtonRoot>
  {/if}
  {tr("app.org.arrangeHint")}
</p>

<Collapsible.Root class="arrange-custom">
  <Collapsible.Trigger class="arrange-custom-trigger">{tr("app.org.customRules")}</Collapsible.Trigger>
  <Collapsible.Panel>
    <div class="arrange-custom-grid">
      <label class="arrange-opt">
        <span>{tr("app.org.groupRowsBy")}</span>
        <select
          class="arrange-select"
          value={arrangeConfig.grouping}
          onchange={(event) => setGrouping(event.currentTarget.value as ArrangeGrouping)}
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
  .arrange { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; font-size: 12px; color: var(--muted); }
  .arrange-opt { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--text); cursor: pointer; }
  :global(.arrange-custom) { margin-top: 8px; font-size: 12px; }
  :global(.arrange-custom-trigger) { border: 0; background: transparent; color: var(--accent-text); cursor: pointer; font: inherit; font-weight: 600; padding: 4px 0; text-align: start; }
  :global(.arrange-custom-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  .arrange-custom-grid { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper); }
  .arrange-select { padding: 3px 6px; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--paper); color: var(--text); font-size: 12px; }
  .rack-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 10px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper); font-size: 12px; color: var(--muted); }
  .rack-stat { display: inline-flex; align-items: center; gap: 6px; }
  .rack-stat--warn { color: var(--danger); font-weight: 600; }
  .rack-bar { width: 56px; height: 6px; border-radius: 99px; background: color-mix(in srgb, var(--muted) 22%, transparent); overflow: hidden; }
  .rack-bar-fill { display: block; height: 100%; background: var(--primary); border-radius: 99px; transition: width 0.2s ease; }
  .rack-filters { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .rack-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border: 1px solid var(--line); border-radius: 99px; background: var(--paper); color: var(--muted); font-size: 11px; cursor: pointer; transition: border-color 0.15s, color 0.15s, background 0.15s; }
  .rack-chip[aria-pressed="true"] { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 12%, var(--paper)); color: var(--accent-text); font-weight: 600; }
  .rack-dot { width: 10px; height: 10px; border-radius: 50%; border: 1px solid var(--line-strong); flex-shrink: 0; }
  .spool-wrap { display: grid; justify-items: center; gap: 2px; }
  .spool-caption { font-size: 9px; line-height: 1.1; color: var(--muted); white-space: nowrap; }
  .shelves-board { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 14px; margin-top: 14px; }
  .shelf { flex: 0 1 auto; min-width: min(260px, 100%); max-width: 100%; padding: 12px; border: 2px solid var(--line-strong); border-radius: 12px; background: var(--paper); }
  .shelf--full { flex: 1 0 100%; }
  .shelf header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin-bottom: 8px; }
  .shelf h3 { margin: 0; font-size: 14px; }
  .unit-mat { padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--muted) 12%, transparent); color: var(--muted); font-size: 10px; }
  .rename-form { display: inline-flex; align-items: center; gap: 4px; }
  .rename-form input { width: 12rem; padding: 2px 6px; border: 1px solid var(--primary); border-radius: 6px; font-size: 13px; }
  .selected-swatch { width: 16px; height: 16px; border-radius: 4px; border: 1px solid var(--line-strong); flex-shrink: 0; }
  .tier { display: grid; gap: 4px; padding-block: 6px; border-bottom: 4px solid var(--line-strong); }
  .tier-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .tier-label { color: var(--muted); font-size: 11px; }
  .slots { display: flex; gap: 4px; overflow-x: auto; scrollbar-gutter: stable; padding: 2px; }
  .slot { display: grid; align-content: start; justify-items: center; gap: 4px; min-width: 44px; min-height: 58px; padding: 3px; border: 1px dashed var(--line); border-radius: 8px; }
  .slot[data-crowded="true"] { border-color: var(--danger); border-style: solid; }
  .slot[data-locked="true"] { background: color-mix(in srgb, var(--muted) 12%, transparent); border-style: solid; opacity: 0.72; }
  .slot-label { display: inline-flex; align-items: center; gap: 3px; color: var(--muted); font-size: 10px; }
  .slot-lock { border: 0; padding: 0; background: none; font-size: 10px; line-height: 1; cursor: pointer; opacity: 0.65; }
  .slot-lock:hover { opacity: 1; }
  .spools { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; }
  :global(.spool) { position: relative; overflow: hidden; width: 34px; height: 34px; padding: 0; border: 2px solid var(--line-strong); border-radius: 8px; background: color-mix(in srgb, var(--muted) 14%, var(--paper)); cursor: grab; transition: opacity 0.15s ease, transform 0.12s ease; }
  :global(.spool:hover) { transform: translateY(-1px); }
  .spool-fill { position: absolute; inset-inline: 0; bottom: 0; pointer-events: none; transition: height 0.2s ease; }
  .spool-fill--depleted { height: 4px; }
  .spool-empty-tag { position: absolute; inset: 0; display: grid; place-items: center; font-size: 9px; font-weight: 700; color: var(--muted); pointer-events: none; }
  :global(.spool[data-status="placed"]) { border-color: var(--success); border-width: 4px; }
  :global(.spool[data-status="missing"]) { border-color: var(--danger); border-width: 4px; border-style: dashed; }
  :global(.spool[aria-pressed="true"]) { outline: 3px solid var(--primary); outline-offset: 2px; }
  :global(.move) { padding: 2px 4px; border: 1px solid var(--primary); border-radius: 6px; background: var(--paper); color: var(--accent-text); font-size: 10px; cursor: pointer; }
  .selected { position: sticky; top: 8px; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; padding: 10px 12px; border: 1px solid var(--primary); border-radius: 10px; background: var(--paper); font-size: 13px; }
</style>
