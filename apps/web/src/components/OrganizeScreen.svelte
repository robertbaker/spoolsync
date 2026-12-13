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
    decideOrganizeCard,
    defaultOrganizeState,
    findOrganizeCards,
    moveOrganizeSpool,
    removeStorage,
    removeStorageType,
    saveStorageType,
    organizeCards,
    organizeSummary,
    parseOrganizePlan,
    parseOrganizeState,
    planOrganizeLocations,
    serializeOrganizeState,
    type OrganizeCard,
    type OrganizeState,
    type OrganizeStatus,
    type StorageType,
  } from "@spoolsync/core/workflow";

  import { local, read, write } from "~/lib/browser/storage/access";
  import { download } from "~/scripts/sync/presentation";
  import type { SyncSession } from "~/scripts/sync/session";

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
    { id: "cards", label: "One at a time" },
    { id: "list", label: "List" },
    { id: "grid", label: "Grid" },
    { id: "shelves", label: "Shelves" },
  ] as const;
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
  let query = $state("");
  let message = $state("");
  let saved = $state(true);
  let dragFrom: number | null = null;
  let drag = $state(0);

  const cards = $derived(organizeCards(inventories.flatMap(({ spools }) => spools), progress));
  const summary = $derived(organizeSummary(cards));
  const card = $derived(cards.find((item) => item.status === "pending" && !skipped.has(item.key)));
  const found = $derived(findOrganizeCards(cards, query));
  const matches = $derived(query.trim() ? new Set(found.map((item) => item.key)) : null);
  const missing = $derived(cards.filter((item) => item.status === "missing"));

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

  function change(next: OrganizeState): void {
    history = [...history.slice(-49), progress];
    update(next);
  }

  function decide(target: OrganizeCard, status: OrganizeStatus): void {
    change(decideOrganizeCard(progress, target, status, new Date()));
    message = `${title(target)}: ${status === "placed" ? "in place" : "not available"}.`;
  }

  function undo(): void {
    const previous = history.at(-1);
    if (!previous) return;
    history = history.slice(0, -1);
    update(previous);
    message = "Last change undone.";
  }

  function move(key: string, location: string): void {
    change(moveOrganizeSpool(progress, key, location));
    message = `Moved to ${location || "no location"}.`;
  }

  function tryChange(apply: () => OrganizeState, done: string): boolean {
    try {
      change(apply());
      message = done;
      return true;
    } catch (error) {
      message = error instanceof Error ? error.message : "That change could not be made.";
      return false;
    }
  }

  const addUnit = (name: string, type: StorageType) =>
    tryChange(() => addStorage(progress, name, type), `Saved ${name.trim()}.`);
  const removeUnit = (unit: string) =>
    void tryChange(() => removeStorage(progress, cards, unit), `Removed ${unit}.`);
  const saveType = (type: StorageType) =>
    tryChange(() => saveStorageType(progress, type), `Saved the ${type.name.trim()} type.`);
  const removeType = (name: string) =>
    void tryChange(() => removeStorageType(progress, name), `Removed the ${name} type.`);

  const useTemplate = (id: string) =>
    void tryChange(() => applyStorageTemplate(progress, id), "Template applied.");

  function arrange(): void {
    const { state: next, unplaced } = arrangeOrganizeSpools(progress, cards);
    change(next);
    message = unplaced
      ? `Arranged. ${unplaced} spools did not fit; add more storage. Undo restores the old places.`
      : "Arranged every spool. Undo restores the old places.";
  }

  function chooseView(next: View): void {
    view = next;
    write(local, VIEW_KEY, next);
  }

  function skip(target: OrganizeCard): void {
    skipped = new Set([...skipped, target.key]);
    message = `Skipped ${title(target)}.`;
  }

  function title({ spool }: OrganizeCard): string {
    return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || "Unnamed spool";
  }

  function onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog")) return;
    if (view !== "cards") return;
    if (event.key === "ArrowRight" && card) decide(card, "placed");
    else if (event.key === "ArrowLeft" && card) decide(card, "missing");
    else if (event.key === "ArrowDown" && card) skip(card);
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
        message = `Loaded locations for ${Object.keys(plan).length} spools.`;
      } else {
        update(parseOrganizeState(text));
        message = "Progress loaded.";
      }
      skipped = new Set();
      history = [];
    } catch (error) {
      message = error instanceof Error ? error.message : "That file could not be read.";
    } finally {
      input.value = "";
    }
  }

  // The shared helper attaches the link and revokes the URL later, so the download is not cut off.
  const downloadProgress = (): void =>
    download("spoolsync-organize.json", serializeOrganizeState(progress), "application/json");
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
      <ButtonRoot class="button secondary" aria-label={`Not available: ${title(item)} #${item.spool.sourceId}`}
        onclick={() => decide(item, "missing")}>Not available</ButtonRoot>
      <ButtonRoot class="button secondary" aria-label={`In place: ${title(item)} #${item.spool.sourceId}`}
        onclick={() => decide(item, "placed")}>In place</ButtonRoot>
    {:else}
      <ButtonRoot class="button secondary" aria-label={`Check ${title(item)} #${item.spool.sourceId} again`}
        onclick={() => change(clearOrganizeDecision(progress, item.key))}>
        {item.status === "missing" ? "Not available" : "In place"} · check again
      </ButtonRoot>
    {/if}
  </span>
{/snippet}

{#snippet row(item: OrganizeCard)}
  <li>
    {@render swatch(item.spool.colors)}
    <span class="name">{title(item)} <span class="meta">#{item.spool.sourceId}</span></span>
    <span class="where">{item.target || "No location"}</span>
    {@render answers(item)}
  </li>
{/snippet}

<section aria-labelledby="organize-title">
  <header>
    <h1 class="page-heading" id="organize-title">{tr("app.nav.organize")}</h1>
    <p class="page-description">
      Swipe right when the spool is where it belongs, left when it isn’t available. Arrow keys work
      too. Swiping never changes your inventory; you choose when to write locations.
    </p>
  </header>

  {#if !saved}
    <p class="notice" role="status">This browser couldn’t save your answers. Download the progress file before leaving.</p>
  {/if}

  {#if cards.length === 0}
    <section class="empty-state">
      <h2 class="section-heading">Load an inventory to get started</h2>
      <a class="button" href="#/load">Load inventories</a>
    </section>
  {:else}
    <p class="counts">
      <strong>{summary.placed}</strong> in place · <strong>{summary.missing}</strong> not available ·
      <strong>{summary.pending}</strong> to check
    </p>
    <progress max={summary.total} value={summary.total - summary.pending} aria-label="Spools checked"></progress>

    <div class="views" role="group" aria-label="View">
      {#each VIEWS as item (item.id)}
        <ToggleRoot class="button secondary" pressed={view === item.id}
          onPressedChange={() => chooseView(item.id)}>{item.label}</ToggleRoot>
      {/each}
    </div>
    <label class="visually-hidden" for="organize-find">Find a spool</label>
    <input id="organize-find" type="search" bind:value={query} placeholder="Find by color, material, brand, id or shelf" />
    <div class="actions">
      <ButtonRoot class="button secondary" disabled={!history.length} onclick={undo}>Undo</ButtonRoot>
    </div>
    <p class="status" role="status">{message}</p>

    {#if view === "cards"}
      {#if matches}
        {#if found.length}
          <ul class="list">{#each found.slice(0, 50) as item (item.key)}{@render row(item)}{/each}</ul>
        {:else}
          <p class="status">No spools match.</p>
        {/if}
      {/if}
    {#if card}
      <article class="card" aria-label="Spool to check" style:translate={`${drag}px 0`}
        style:rotate={`${drag / 40}deg`}
        data-swipe={drag >= SWIPE_DISTANCE ? "placed" : drag <= -SWIPE_DISTANCE ? "missing" : undefined}
        onpointerdown={startDrag} onpointermove={moveDrag}
        onpointerup={() => endDrag()} onpointercancel={() => endDrag(true)}>
        <p class="target">{card.target || "No location set"}</p>
        {@render swatch(card.spool.colors)}
        <h2>{title(card)}</h2>
        <p class="meta">
          #{card.spool.sourceId}{#if card.spool.remainingWeight !== null}{" · "}{Math.round(card.spool.remainingWeight)} g left{/if}
        </p>
      </article>
      <div class="actions">
        <ButtonRoot class="button secondary" onclick={() => card && decide(card, "missing")}>← Not available</ButtonRoot>
        <ButtonRoot class="button secondary" onclick={() => card && skip(card)}>Skip</ButtonRoot>
        <ButtonRoot class="button" onclick={() => card && decide(card, "placed")}>In place →</ButtonRoot>
      </div>
    {:else}
      <section class="empty-state">
        <h2 class="section-heading">{summary.pending ? "Only skipped spools are left" : "Every spool is checked"}</h2>
        {#if summary.pending}
          <ButtonRoot class="button" onclick={() => (skipped = new Set())}>Go through skipped spools</ButtonRoot>
        {/if}
      </section>
    {/if}
    {#if missing.length}
      <section class="section-block">
        <h2 class="section-heading">Not available ({missing.length})</h2>
        <ul class="list">{#each missing as item (item.key)}{@render row(item)}{/each}</ul>
      </section>
    {/if}
    {:else if view === "list"}
      <ul class="list">{#each found as item (item.key)}{@render row(item)}{/each}</ul>
    {:else if view === "grid"}
      <ul class="grid">
        {#each found as item (item.key)}
          <li data-status={item.status}>
            {@render swatch(item.spool.colors)}
            <span class="name">{title(item)}</span>
            <span class="meta">#{item.spool.sourceId} · {item.target || "No location"}</span>
            {@render answers(item)}
          </li>
        {/each}
      </ul>
    {:else}
      <OrganizeShelfMap {cards} {progress} {matches} onMove={move} onDecide={decide}
        onAddStorage={addUnit} onRemoveStorage={removeUnit} onSaveType={saveType} onRemoveType={removeType} onTemplate={useTemplate} onArrange={arrange} />
    {/if}

    {#each writes as { source, changes } (source)}
      <section class="section-block">
        <h2 class="section-heading">Write locations to {SOURCE_LABELS[source]}</h2>
        <p class="page-description">
          {changes.length} in-place {changes.length === 1 ? "spool has" : "spools have"} a different
          saved location. A rollback file downloads before anything is written.
        </p>
        <Collapsible.Root class="preview-changes">
          <Collapsible.Trigger class="preview-changes-trigger">Preview changes</Collapsible.Trigger>
          <Collapsible.Panel>
            <ul class="list">
              {#each changes as change, index (index)}
                {#if change.kind === "update"}
                  <li>
                    <span class="name">#{change.spool.sourceId}</span>
                    {#each change.changes as item (item.field)}
                      <span class="where">{item.from || "(none)"} → {item.to}</span>
                    {/each}
                  </li>
                {/if}
              {/each}
            </ul>
          </Collapsible.Panel>
        </Collapsible.Root>
        <div class="actions">
          <ButtonRoot class="button" disabled={busy} onclick={() => writeLocations(source)}>
            Write {changes.length} {changes.length === 1 ? "location" : "locations"}
          </ButtonRoot>
        </div>
      </section>
    {/each}
    <div bind:this={writeStatus} aria-live="polite"></div>

  {/if}

  <section class="section-block">
    <h2 class="section-heading">Files</h2>
    <p class="page-description">
      A storage plan is a CSV with <code>ID</code> and <code>Location</code> columns. Without one, each
      spool’s saved location is used. The progress file also works with <code>spoolsync organize</code>.
    </p>
    <div class="actions">
      <label class="file">Storage plan (CSV)<input type="file" accept=".csv,text/csv" onchange={(event) => importFile(event, "plan")} /></label>
      <label class="file">Saved progress (JSON)<input type="file" accept=".json,application/json" onchange={(event) => importFile(event, "progress")} /></label>
      <ButtonRoot class="button secondary" onclick={downloadProgress}>Download progress</ButtonRoot>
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
    display: grid;
    justify-items: center;
    gap: 10px;
    max-width: 30rem;
    margin-top: 16px;
    padding: 24px;
    border: 2px solid var(--line-strong);
    border-radius: 18px;
    corner-shape: squircle;
    background: var(--paper);
    text-align: center;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
  }
  .card[data-swipe="placed"] { border-color: var(--success); }
  .card[data-swipe="missing"] { border-color: var(--danger); }
  .card h2 { margin: 0; font-size: 20px; overflow-wrap: anywhere; }
  .card .swatch { width: 96px; height: 96px; }
  .target { margin: 0; font-size: 22px; font-weight: 760; color: var(--accent-text); }
  .meta { color: var(--muted); font-size: 13px; }
  .card .meta { margin: 0; }
  .swatch { flex: none; width: 18px; height: 18px; border: 1px solid color-mix(in oklab, var(--ink) 28%, transparent); border-radius: 50%; }
  .actions { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; max-width: 30rem; margin-top: 14px; }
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
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 10px; margin: 12px 0 0; padding: 0; list-style: none; }
  .grid li { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 12px; border: 2px solid var(--line); border-radius: 12px; background: var(--paper); text-align: center; }
  .grid li[data-status="placed"] { border-color: var(--success); }
  .grid li[data-status="missing"] { border-color: var(--danger); border-style: dashed; }
  .grid .swatch { width: 48px; height: 48px; }
  .grid .answers { justify-content: center; margin-top: auto; padding-top: 4px; }
  .file { display: grid; gap: 4px; font-size: 13px; }
</style>
