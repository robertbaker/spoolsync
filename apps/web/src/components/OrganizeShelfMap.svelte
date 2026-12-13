<script lang="ts">
  import { tr } from "../lib/i18n";
  import {
    organizeShelves,
    storageTypes,
    type OrganizeCard,
    type OrganizeState,
    type OrganizeStatus,
    type StorageType,
  } from "@spoolsync/core/workflow";

  import OrganizeStorageSetup from "./OrganizeStorageSetup.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  let {
    cards,
    progress,
    matches,
    onMove,
    onDecide,
    onAddStorage,
    onRemoveStorage,
    onSaveType,
    onRemoveType,
    onTemplate,
    onArrange,
  }: {
    cards: readonly OrganizeCard[];
    progress: OrganizeState;
    /** Spools matching the search; the others are dimmed. Null when not searching. */
    matches: ReadonlySet<string> | null;
    onMove: (key: string, location: string) => void;
    onDecide: (card: OrganizeCard, status: OrganizeStatus) => void;
    onAddStorage: (name: string, type: StorageType) => boolean;
    onRemoveStorage: (unit: string) => void;
    onSaveType: (type: StorageType) => boolean;
    onRemoveType: (name: string) => void;
    onTemplate: (id: string) => void;
    onArrange: () => void;
  } = $props();

  let selectedKey = $state<string | null>(null);
  const shelves = $derived(organizeShelves(cards, progress.layout));
  const unplaced = $derived(cards.filter((card) => !card.target));
  const selected = $derived(cards.find((card) => card.key === selectedKey));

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

  function drop(event: DragEvent, location: string): void {
    event.preventDefault();
    const key = event.dataTransfer?.getData("text/plain");
    if (key && cards.some((card) => card.key === key)) move(key, location);
  }
</script>

{#snippet chip(card: OrganizeCard)}
  <ToggleRoot
    class="spool"
    draggable="true"
    data-status={card.status}
    pressed={selectedKey === card.key}
    aria-label={`${title(card)} #${card.spool.sourceId}`}
    title={`${title(card)} #${card.spool.sourceId}`}
    style={`${matches && !matches.has(card.key) ? "opacity: 0.15;" : ""} background: ${fill(card.spool.colors)};`}
    ondragstart={(event: DragEvent) => event.dataTransfer?.setData("text/plain", card.key)}
    onPressedChange={() => (selectedKey = selectedKey === card.key ? null : card.key)}
  ></ToggleRoot>
{/snippet}

{#snippet cell(location: string, label: string, items: readonly OrganizeCard[])}
  <div
    class="slot"
    role="group"
    aria-label={location || tr("app.org.noLocation")}
    ondragover={(event) => event.preventDefault()}
    ondrop={(event) => drop(event, location)}
  >
    <span class="slot-label">{label}</span>
    <div class="spools">{#each items as card (card.key)}{@render chip(card)}{/each}</div>
    {#if selected && selected.target !== location}
      <ButtonRoot class="move" aria-label={tr("app.org.moveHereAria", { location: location || tr("app.org.noLocation") })}
        onclick={() => selected && move(selected.key, location)}>{tr("app.org.moveHere")}</ButtonRoot>
    {/if}
  </div>
{/snippet}

<p class="page-description">{tr("app.org.mapIntro")}</p>

{#if selected}
  <div class="selected" role="status">
    <strong>{title(selected)} #{selected.spool.sourceId}</strong>
    <span>{selected.target || tr("app.org.noLocation")}</span>
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "placed")}>{tr("app.org.inPlace")}</ButtonRoot>
    <ButtonRoot class="button secondary" onclick={() => selected && onDecide(selected, "missing")}>{tr("app.org.notAvailable")}</ButtonRoot>
    <ButtonRoot class="button secondary" onclick={() => (selectedKey = null)}>{tr("app.org.close")}</ButtonRoot>
  </div>
{/if}

{#if unplaced.length || selected}
  <section class="shelf" aria-label={tr("app.org.noLocation")}>
    <h3>{tr("app.org.noLocationCount", { count: unplaced.length })}</h3>
    {@render cell("", "", unplaced)}
  </section>
{/if}

{#each shelves as shelf (shelf.unit)}
  <section class="shelf" aria-label={shelf.unit}>
    <header>
      <h3>{shelf.unit}</h3>
      {#if progress.unitTypes[shelf.unit]}<span class="tier-label">{progress.unitTypes[shelf.unit]}</span>{/if}
      {#if shelf.tiers.every((tier) => tier.slots.every((slot) => !slot.cards.length))}
        <ButtonRoot class="move" aria-label={tr("app.org.removeAria", { name: shelf.unit })} onclick={() => onRemoveStorage(shelf.unit)}>{tr("app.org.remove")}</ButtonRoot>
      {/if}
    </header>
    {#each shelf.tiers as tier (tier.tier)}
      <div class="tier">
        <span class="tier-label">
          {tier.tier}{#if tier.capacity}{tier.tier ? " · " : ""}{tr("app.org.ofCapacity", { count: tier.slots[0]!.cards.length, capacity: tier.capacity })}{/if}
        </span>
        <div class="slots">
          {#each tier.slots as slot (slot.slot)}
            {@render cell(slot.location, slot.slot ? String(slot.slot) : "", slot.cards)}
          {/each}
        </div>
      </div>
    {/each}
  </section>
{/each}


<p class="arrange">
  <ButtonRoot class="button secondary" onclick={onArrange}>{tr("app.org.arrange")}</ButtonRoot>
  {tr("app.org.arrangeHint")}
</p>

<OrganizeStorageSetup
  types={storageTypes(progress)}
  custom={progress.types}
  units={shelves.map((shelf) => shelf.unit)}
  {onAddStorage}
  {onSaveType}
  {onRemoveType}
  {onTemplate}
/>

<style>
  .arrange { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; font-size: 12px; color: var(--muted); }
  .shelf { margin-top: 18px; padding: 12px; border: 2px solid var(--line-strong); border-radius: 12px; background: var(--paper); }
  .shelf header { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; }
  .shelf h3 { margin: 0; font-size: 14px; }
  .tier { display: grid; gap: 4px; padding-block: 6px; border-bottom: 4px solid var(--line-strong); }
  .tier-label { color: var(--muted); font-size: 11px; }
  .slots { display: flex; gap: 4px; overflow-x: auto; scrollbar-gutter: stable; padding: 2px; }
  .slot { display: grid; align-content: start; justify-items: center; gap: 4px; min-width: 44px; min-height: 58px; padding: 3px; border: 1px dashed var(--line); border-radius: 8px; }
  .slot-label { color: var(--muted); font-size: 10px; }
  .spools { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; }
  :global(.spool) { width: 32px; height: 32px; border: 2px solid var(--line-strong); border-radius: 50%; cursor: grab; }
  :global(.spool[data-status="placed"]) { border-color: var(--success); border-width: 4px; }
  :global(.spool[data-status="missing"]) { border-color: var(--danger); border-width: 4px; border-style: dashed; }
  :global(.spool[aria-pressed="true"]) { outline: 3px solid var(--primary); outline-offset: 2px; }
  :global(.move) { padding: 2px 4px; border: 1px solid var(--primary); border-radius: 6px; background: var(--paper); color: var(--accent-text); font-size: 10px; cursor: pointer; }
  .selected { position: sticky; top: 8px; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; padding: 10px 12px; border: 1px solid var(--primary); border-radius: 10px; background: var(--paper); font-size: 13px; }
</style>
