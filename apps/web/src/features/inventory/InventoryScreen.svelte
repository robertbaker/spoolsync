<script lang="ts">
  import {
    SOURCE_LABELS,
    type CommonSpool,
    type LoadResult,
    type SourceId,
  } from "@spoolsync/core/core/model";
  import { isRunningLow } from "@spoolsync/core/core/stock";
  import {
    checkInventoryHealth,
    formatReorderList,
    reorderItems,
    spoolKey,
    type HealthIssue,
  } from "@spoolsync/core/workflow";
  import { readScan } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import {
    DISPLAY_CHANGED,
    readDisplaySettings,
    updateDisplaySettings,
    type WeightUnit,
  } from "@spoolsync/web-shared/features/units/units";
  import { onMount, tick, type Snippet } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { healthIssueLabel, tr } from "../../i18n";
  import { readWatchlist, toggleWatched } from "../insights/snapshot-storage";
  import { loadMatchDecisions } from "../review/match-decision-storage";
  import { readPreferences, updatePreferences, type SortKey } from "../settings/preferences";
  import WorkspaceIcon from "../shell/WorkspaceIcon.svelte";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import { combinedCsvFile, downloadTextFile, viewCsvFile, viewJsonFile } from "./inventory-export";
  import { inventoryView, nextSort, type TableSort } from "./inventory-table";
  import InventoryColumns from "./InventoryColumns.svelte";
  import InventoryExportMenu from "./InventoryExportMenu.svelte";
  import InventoryLowStockRules from "./InventoryLowStockRules.svelte";
  import InventoryTable from "./InventoryTable.svelte";
  import InventoryViews from "./InventoryViews.svelte";
  import { percentChoices } from "./low-stock-choices";
  import {
    LOW_STOCK_CHOICES,
    loadLowStockPercent,
    loadLowStockPolicy,
    saveLowStockPercent,
  } from "./low-stock-storage";
  import { EMPTY_VIEW, sanitizeSettings, VIEW_PARAM, type ViewSettings } from "./saved-views";
  import SpoolDrawer from "./SpoolDrawer.svelte";
  import { readColumns, saveColumns, type TableColumn } from "./table-columns";
  import { WINDOW_STEP, nextLimit, windowSections } from "./table-window";
  import { inventoryHash, sharedViewFromHash, supportedInsight } from "./view-routes";

  let {
    inventories,
    session = null,
    issue,
    params,
    stagedFixCount,
    recordFixes,
  }: {
    inventories: readonly LoadResult[];
    session?: SyncSession | null;
    issue: HealthIssue | undefined;
    params: URLSearchParams;
    stagedFixCount: number;
    recordFixes: Snippet<[CommonSpool]>;
  } = $props();

  const saved = readPreferences();
  let search = $state("");
  let source = $state<SourceId | "">("");
  let material = $state("");
  let minGrams = $state<number | null>(null);
  let maxGrams = $state<number | null>(null);
  let group = $state<ViewSettings["group"]>("none");
  let sort = $state<TableSort>(saved.tableSort ?? null);
  let lowOnly = $state(saved.lowOnly ?? false);
  let columns = $state<readonly TableColumn[]>(readColumns());
  let unit = $state<WeightUnit>(readDisplaySettings().weightUnit);
  let lowPercent = $state(loadLowStockPercent());
  let policyRevision = $state(0);
  let rulesOpen = $state(false);
  // Phones collapse the table tools so the spools start near the top; wider screens always show them.
  let toolsOpen = $state(false);
  let windowState = $state({ signature: "", limit: WINDOW_STEP });
  let message = $state("");
  let sampleStatus = $state("");
  let tableStatus = $state("");
  let drawerKey = $state<string | null>(null);
  let opener: HTMLElement | null = null;
  let watchRevision = $state(0);
  const watchedKeys = $derived.by(() => {
    void watchRevision;
    return new Set(readWatchlist());
  });

  function toggleRowWatch(key: string): void {
    toggleWatched(key);
    watchRevision++;
  }
  let tableRegion = $state<HTMLElement>();
  let searchInput = $state<HTMLInputElement>();
  let viewsPanel = $state<ReturnType<typeof InventoryViews>>();

  const rows = $derived(inventories.flatMap((inventory) => inventory.spools));
  // A source filter outlives its inventory when a connection changes; drop it so the table is not empty.
  $effect(() => {
    if (source && !inventories.some((inventory) => inventory.source === source)) source = "";
  });
  const affectedSpools = $derived(checkInventoryHealth(inventories).affected);
  const materials = $derived(
    [
      ...new Set(
        rows
          .map((spool) => spool.material?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    ].toSorted((a, b) => a.localeCompare(b)),
  );
  const policy = $derived.by(() => {
    void policyRevision;
    return loadLowStockPolicy();
  });
  const isLow = (spool: CommonSpool): boolean => isRunningLow(spool, policy);
  const lowCount = $derived(rows.filter(isLow).length);
  // A "low only" choice that matches nothing in this inventory is ignored, as the website does.
  const lowActive = $derived(lowOnly && lowCount > 0);
  const settings = $derived(
    sanitizeSettings({
      search,
      lowOnly: lowActive,
      insight: issue ?? null,
      sort,
      group,
      material,
      minGrams,
      maxGrams,
    }),
  );
  const view = $derived(
    inventoryView(rows, { search, source, issue, lowOnly: lowActive, isLow, view: settings }),
  );
  const rangeActive = $derived(Boolean(material || minGrams !== null || maxGrams !== null));
  const hasActiveFilters = $derived(
    Boolean(search.trim() || source || issue || lowActive || rangeActive),
  );
  const signature = $derived(
    JSON.stringify([
      search,
      source,
      issue,
      lowActive,
      material,
      minGrams,
      maxGrams,
      group,
      sort,
      rows.length,
      policyRevision,
    ]),
  );
  const limit = $derived(windowState.signature === signature ? windowState.limit : WINDOW_STEP);
  const windowed = $derived(windowSections(view.sections, limit));
  const counts = $derived(
    inventories
      .map((inventory) => `${SOURCE_LABELS[inventory.source]}: ${inventory.spools.length}`)
      .join(" · "),
  );
  const thresholdChoices = $derived(percentChoices(LOW_STOCK_CHOICES, lowPercent));

  onMount(() => {
    const syncUnit = (): void => {
      unit = readDisplaySettings().weightUnit;
    };
    document.addEventListener(DISPLAY_CHANGED, syncUnit);
    return () => document.removeEventListener(DISPLAY_CHANGED, syncUnit);
  });

  // Consume the link when its filters can be applied, including after a hash-only navigation.
  $effect(() => {
    if (!params.has(VIEW_PARAM)) return;
    const shared = sharedViewFromHash(location.hash);
    if (shared.kind === "none") return;
    if (shared.kind === "view" && (!rows.length || !viewsPanel)) return;
    history.replaceState(history.state, "", `${location.pathname}${location.search}${shared.hash}`);
    if (shared.kind === "damaged") {
      message = tr("app.inv.badLink");
      return;
    }
    source = "";
    viewsPanel?.announceShared(shared.settings);
  });

  function applySettings(next: ViewSettings): void {
    const clean = sanitizeSettings(next);
    search = clean.search;
    lowOnly = clean.lowOnly;
    sort = clean.sort;
    material = clean.material;
    minGrams = clean.minGrams;
    maxGrams = clean.maxGrams;
    group = clean.group;
    updatePreferences({ lowOnly: lowOnly || undefined, tableSort: sort ?? undefined });
    const nextIssue = supportedInsight(clean);
    if (nextIssue !== issue) location.hash = inventoryHash(nextIssue);
  }

  function clearFilters(): void {
    source = "";
    applySettings({
      ...settings,
      search: "",
      lowOnly: false,
      insight: null,
      material: "",
      minGrams: null,
      maxGrams: null,
    });
  }

  function resetView(): void {
    source = "";
    applySettings(EMPTY_VIEW);
  }

  function toggleSort(key: SortKey, label: string): void {
    sort = nextSort(sort, key);
    updatePreferences({ tableSort: sort ?? undefined });
    tableStatus = sort
      ? tr("app.inv.sortedBy", {
          column: label,
          direction: tr(sort.direction === "asc" ? "app.inv.ascending" : "app.inv.descending"),
          count: view.spools.length,
        })
      : tr("app.inv.loadedOrder", { count: view.spools.length });
  }

  async function showMore(all: boolean): Promise<void> {
    const focusIndex = windowed.shown;
    windowState = { signature, limit: all ? windowed.total : nextLimit(limit, windowed.total) };
    await tick();
    tableStatus = tr("table.window.status", { shown: windowed.shown, total: windowed.total });
    tableRegion?.querySelectorAll<HTMLElement>("[data-open-spool]")[focusIndex]?.focus();
  }

  function toggleLowOnly(): void {
    lowOnly = !lowActive;
    updatePreferences({ lowOnly: lowOnly || undefined });
  }

  function changeThreshold(value: string): void {
    lowPercent = Number(value);
    saveLowStockPercent(lowPercent);
    policyRevision += 1;
  }

  function changeUnit(next: WeightUnit): void {
    unit = updateDisplaySettings({ weightUnit: next }).weightUnit;
  }

  function changeColumns(next: readonly string[]): void {
    columns = saveColumns(next);
  }

  function exportView(format: "csv" | "json"): void {
    if (!view.spools.length) {
      message = tr("app.inv.exportNone");
      return;
    }
    const now = new Date();
    downloadTextFile(
      format === "csv" ? viewCsvFile(view.spools, now) : viewJsonFile(view.spools, now),
    );
    message = tr("app.inv.exported", { count: view.spools.length });
  }

  function downloadAll(): void {
    downloadTextFile(combinedCsvFile(inventories, new Date()));
    message = tr("app.inv.downloaded", { count: rows.length });
  }

  async function copyReorderList(): Promise<void> {
    const items = reorderItems(inventories, loadMatchDecisions(), policy);
    try {
      await navigator.clipboard.writeText(formatReorderList(items));
      message = tr("app.inv.copiedReorder", { count: items.length });
    } catch {
      message = tr("app.inv.copyFailed");
    }
  }

  function handleSearchKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && search) {
      event.preventDefault();
      search = "";
      return;
    }
    if (event.key === "Enter" && search.trim()) {
      const result = readScan(search, rows);
      if (result.kind === "spool") {
        event.preventDefault();
        opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
        drawerKey = spoolKey(result.spool);
      } else if (result.kind === "not-loaded") {
        event.preventDefault();
        message = tr("app.ws.noMatch");
      }
    }
  }

  function openSpool(key: string, event: MouseEvent): void {
    opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    drawerKey = key;
  }

  function handleRowClick(key: string, event: MouseEvent): void {
    if (window.getSelection()?.toString()) return;
    const target = event.target;
    if (target instanceof Element && target.closest("a, button, input, select, label")) return;
    openSpool(key, event);
  }

  function closeDrawer(): void {
    watchRevision++;
    const key = drawerKey;
    drawerKey = null;
    // The table may have been redrawn while the drawer was open, so look the opener up again.
    const target =
      opener?.isConnected && opener.tabIndex >= 0
        ? opener
        : key
          ? tableRegion?.querySelector<HTMLElement>(`[data-open-spool="${CSS.escape(key)}"]`)
          : null;
    target?.focus();
    opener = null;
  }
</script>

<header class="inventory-heading">
  <div>
    <h1 class="page-heading">{tr("app.nav.inventory")}</h1>
    {#if inventories.length}
      <p class="page-description">
        {tr("app.inv.summary", { spools: rows.length, sources: inventories.length })}
      </p>
    {/if}
  </div>
  {#if inventories.length}<a class="button" href="#/load">{tr("app.page.load")}</a>{/if}
</header>

{#if inventories.length}
  <section class="inventory-actions" aria-label={tr("app.inv.tasks")}>
    {#if rows.length}
      <div class="inventory-action">
        <div class="action-icon health"><WorkspaceIcon name="health" size={22} /></div>
        <div class="action-content">
          <h2>{tr("app.inv.fix")}</h2>
          <p>
            {affectedSpools
              ? tr("app.inv.issues", { count: affectedSpools })
              : tr("app.inv.noIssues")}
          </p>
        </div>
        <a class="button outline" href="#/tools">{tr("app.inv.check")}</a>
      </div>
    {/if}
    <div class="inventory-action">
      <div class="action-icon"><WorkspaceIcon name="compare" size={22} /></div>
      <div class="action-content">
        <h2>{tr("app.inv.sync")}</h2>
        <p>{inventories.length > 1 ? tr("app.inv.syncMany") : tr("app.inv.syncOne")}</p>
      </div>
      {#if inventories.length > 1}
        <a class="button outline" href="#/review">{tr("app.inv.reviewDiffs")}</a>
      {:else}
        <a class="button outline" href="#/load">{tr("app.inv.addAnother")}</a>
      {/if}
    </div>
  </section>
  {#if stagedFixCount}
    <section class="staged-fixes" aria-label={tr("app.inv.staged")}>
      <div>
        <strong>{tr("app.inv.stagedCount", { count: stagedFixCount })}</strong>
        <p>{tr("app.inv.stagedHint")}</p>
      </div>
      <a class="button" href="#/apply?from=health">{tr("app.inv.previewFixes")}</a>
    </section>
  {/if}
{/if}

<section
  class="spool-panel"
  aria-labelledby={inventories.length ? "spools-title" : "empty-inventory-title"}
>
  {#if inventories.length}
    <header><h2 id="spools-title">{tr("app.inv.spools")}</h2></header>
  {/if}
  {#if rows.length}
    <div class="spool-content">
      <div class="spool-toolbar">
        <label class="search">
          <span class="sr-only">{tr("app.inv.search")}</span>
          <WorkspaceIcon name="search" size={19} />
          <input
            bind:this={searchInput}
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            placeholder={tr("app.inv.search")}
            bind:value={search}
            onkeydown={handleSearchKeydown}
          />
          {#if search}
            <button
              type="button"
              class="clear-search"
              aria-label={tr("app.ws.clear")}
              onclick={() => {
                search = "";
                searchInput?.focus();
              }}
            >
              ×
            </button>
          {/if}
        </label>
        <label>
          <span class="sr-only">{tr("app.inv.filterSource")}</span>
          <select bind:value={source}>
            <option value="">{tr("app.inv.allSources")}</option>
            {#each inventories as inventory (inventory.source)}
              <option value={inventory.source}>{SOURCE_LABELS[inventory.source]}</option>
            {/each}
          </select>
        </label>
        {#if materials.length > 1 || material}
          <label>
            <span class="sr-only">{tr("app.inv.filterMaterial")}</span>
            <select bind:value={material}>
              <option value="">{tr("app.inv.allMaterials")}</option>
              {#if material && !materials.includes(material)}
                <option value={material}>{tr("app.inv.materialContains", { material })}</option>
              {/if}
              {#each materials as item (item)}
                <option value={item}>{item}</option>
              {/each}
            </select>
          </label>
        {/if}
        {#if issue}
          <a
            class="issue-filter"
            href="#/inventory"
            aria-label={tr("app.inv.clearFilter", { label: healthIssueLabel(issue) })}
          >
            {healthIssueLabel(issue)} <span aria-hidden="true">×</span>
          </a>
        {/if}
      </div>

      <ButtonRoot
        class="tool-button tools-toggle"
        aria-expanded={toolsOpen}
        aria-controls="table-tools"
        onclick={() => (toolsOpen = !toolsOpen)}
      >
        {tr("app.inv.tableTools")}
      </ButtonRoot>

      <div
        id="table-tools"
        class={["tools-row", toolsOpen && "open"]}
        role="group"
        aria-label={tr("app.inv.tableTools")}
      >
        <label class="inline-field">
          <span>{tr("app.inv.lowAt")}</span>
          <select
            value={String(lowPercent)}
            onchange={(event) => changeThreshold(event.currentTarget.value)}
            aria-label={tr("app.prefs.lowStock")}
          >
            {#each thresholdChoices as value (value)}
              <option value={String(value)}>{tr("app.inv.percent", { percent: value })}</option>
            {/each}
          </select>
        </label>
        <ButtonRoot
          class="tool-button"
          aria-expanded={rulesOpen}
          aria-controls="low-stock-rules"
          onclick={() => (rulesOpen = !rulesOpen)}
        >
          {tr("app.inv.customRules")}
        </ButtonRoot>
        {#if lowCount > 0}
          <ToggleRoot class="tool-button low" pressed={lowActive} onPressedChange={toggleLowOnly}>
            {tr("app.inv.runningLow", { count: lowCount })}
          </ToggleRoot>
        {/if}
        <fieldset class="unit-toggle">
          <legend class="sr-only">{tr("app.inv.weightUnit")}</legend>
          <label>
            <input
              type="radio"
              name="inventory-weight-unit"
              value="g"
              checked={unit === "g"}
              onchange={() => changeUnit("g")}
            /><span>{tr("app.inv.grams")}</span>
          </label>
          <label>
            <input
              type="radio"
              name="inventory-weight-unit"
              value="oz"
              checked={unit === "oz"}
              onchange={() => changeUnit("oz")}
            /><span>{tr("app.inv.ounces")}</span>
          </label>
        </fieldset>
        <InventoryColumns {columns} onChange={changeColumns} />
        <a class="tool-button" href="#/workshop">{tr("app.nav.workshop")}</a>
        <InventoryExportMenu
          showReorder={lowCount > 0}
          onExportView={exportView}
          onDownloadAll={downloadAll}
          onCopyReorder={copyReorderList}
        />
      </div>

      {#if rulesOpen}
        <InventoryLowStockRules
          id="low-stock-rules"
          spools={rows}
          revision={policyRevision}
          onChange={() => (policyRevision += 1)}
        />
      {/if}

      <Collapsible.Root class="views-details">
        <Collapsible.Trigger class="views-trigger">
          <span>{tr("app.inv.moreFilters")}</span>
          <span class="views-chevron" aria-hidden="true">▾</span>
        </Collapsible.Trigger>
        <Collapsible.Panel class="views-panel">
          <InventoryViews
            bind:this={viewsPanel}
            current={settings}
            onApply={applySettings}
            onClear={resetView}
            canClear={hasActiveFilters}
          />
        </Collapsible.Panel>
      </Collapsible.Root>

      <p class="message" role="status">{message}</p>
      <div class="summary-row">
        <p class="summary" role="status">
          {hasActiveFilters
            ? tr("app.inv.showingOf", { shown: view.spools.length, total: rows.length, counts })
            : counts}
        </p>
        {#if hasActiveFilters}
          <ButtonRoot class="tool-button" onclick={clearFilters}>
            {tr("app.inv.clearFilters")}
          </ButtonRoot>
        {/if}
      </div>

      {#if view.spools.length}
        <InventoryTable
          {columns}
          {windowed}
          count={view.spools.length}
          {sort}
          {unit}
          {isLow}
          {watchedKeys}
          {tableStatus}
          bind:tableRegion
          onSort={toggleSort}
          onOpen={openSpool}
          onRowClick={handleRowClick}
          onWatch={toggleRowWatch}
          onShowMore={showMore}
        />
      {:else}
        <div class="spool-empty" role="status">
          <p>{tr("app.inv.noMatch")}</p>
        </div>
      {/if}
    </div>
  {:else if inventories.length}
    <p class="spool-empty">{tr("app.inv.noSpools")}</p>
  {:else}
    <div class="spool-empty">
      <h2 id="empty-inventory-title">{tr("app.inv.emptyTitle")}</h2>
      <p>{tr("app.inv.emptyHint")}</p>
      <div class="button-row">
        <a class="button" href="#/load">{tr("app.page.load")}</a>
        <ButtonRoot
          class="button secondary"
          onclick={async () => {
            sampleStatus = await tryLoadSampleInventories();
          }}
        >
          {tr("app.load.start.trySamples")}
        </ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </div>
  {/if}
</section>

<SpoolDrawer
  {inventories}
  {session}
  openKey={drawerKey}
  {unit}
  {recordFixes}
  onClose={closeDrawer}
/>

<style>
  .inventory-heading {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px;
  }
  .inventory-heading :global(.button) {
    min-height: 44px;
    padding-inline: 20px;
    font-size: 14.5px;
    box-shadow: var(--shadow-xs);
  }
  .inventory-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
    gap: 12px;
    margin-block: 22px 18px;
  }
  .inventory-action {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    padding: 15px 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  .inventory-action:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .action-icon {
    display: grid;
    place-items: center;
    flex: none;
    inline-size: 40px;
    block-size: 40px;
    border: 1px solid color-mix(in oklab, var(--primary) 22%, transparent);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    color: var(--accent-text);
    background: var(--accent-soft);
  }
  .action-icon.health {
    border-color: color-mix(in oklab, var(--info) 24%, transparent);
    color: var(--info);
    background: color-mix(in oklab, var(--info) 11%, var(--paper));
  }
  .action-content {
    flex: 1 1 10rem;
    min-inline-size: 0;
  }
  .action-content h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .spool-panel h2 {
    font-size: clamp(18px, 1.5vw, 21px);
    line-height: 1.2;
    font-weight: 740;
    letter-spacing: -0.03em;
    margin: 0;
  }
  .action-content p,
  .staged-fixes p {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
  }
  .inventory-action :global(.button),
  .staged-fixes :global(.button) {
    min-height: 38px;
    padding-inline: 14px;
    font-size: 13px;
  }
  .staged-fixes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-block-end: 18px;
    padding: 13px 18px;
    border: 1px solid color-mix(in oklab, var(--primary) 28%, var(--line));
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--accent-soft);
    box-shadow: var(--shadow-xs);
  }
  .inventory-heading + .spool-panel {
    margin-block-start: 22px;
  }
  .spool-panel {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: clip;
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-sm);
  }
  .spool-panel > header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 15px 20px;
    background: var(--surface-subtle);
    border-block-end: 1px solid var(--line);
  }
  .spool-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 16px 20px 12px;
    min-inline-size: 0;
  }
  .spool-toolbar,
  .tools-row {
    display: flex;
    flex-wrap: wrap;
    flex-wrap: balance;
    gap: 8px;
    align-items: center;
  }
  .tools-row {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  .spool-content :global(.tools-toggle) {
    display: none;
  }
  .spool-toolbar input,
  .spool-toolbar select,
  .inline-field select {
    min-height: 38px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.4rem;
    padding-inline-start: 12px;
    font-size: 13.5px;
    line-height: 1.35;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .spool-toolbar input:hover,
  .spool-toolbar select:hover,
  .inline-field select:hover {
    border-color: var(--line-strong);
  }
  .spool-toolbar input {
    padding-inline-end: 12px;
  }
  .spool-toolbar select {
    min-width: 156px;
    max-width: 100%;
  }
  .spool-toolbar input:focus-visible,
  .spool-toolbar select:focus-visible,
  .inline-field select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .spool-toolbar .search {
    display: flex;
    align-items: center;
    position: relative;
    width: min(100%, 320px);
    color: var(--muted);
  }
  .search :global(svg) {
    position: absolute;
    inset-inline-start: 12px;
    pointer-events: none;
  }
  .search input {
    width: 100%;
    padding-inline: 38px 36px;
    color: var(--ink);
  }
  .search .clear-search {
    position: absolute;
    inset-block: 50%;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    display: grid;
    place-items: center;
    inline-size: 28px;
    block-size: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 16px;
    cursor: pointer;
  }
  .search .clear-search:hover {
    background: var(--secondary);
    color: var(--ink);
  }
  .tools-row a.tool-button {
    text-decoration: none;
  }
  .issue-filter {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 4px 12px;
    border: 1px solid color-mix(in oklab, var(--primary) 38%, var(--line));
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: 13px;
    font-weight: 640;
    text-decoration: none;
  }
  .issue-filter {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    transition:
      background-color 0.12s ease,
      border-color 0.12s ease;
  }
  .issue-filter:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .issue-filter:hover {
    background: color-mix(in oklab, var(--primary) 20%, var(--paper));
    border-color: var(--primary);
  }
  .inline-field {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }
  .inline-field select {
    min-height: 36px;
    padding-block: 0.35rem;
    padding-inline-start: 10px;
  }
  :global(.tool-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-block-size: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  :global(.tool-button:hover:not(:disabled)) {
    border-color: var(--line-strong);
    background: var(--secondary);
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.tool-button:not(:disabled):active),
    .issue-filter:active {
      scale: 0.97;
    }
  }
  :global(.tool-button:focus-visible),
  :global(.sort-button:focus-visible),
  :global(.details-button:focus-visible),
  :global(.views-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.tool-button[aria-expanded="true"]),
  :global(.tool-button[aria-pressed="true"]) {
    border-color: var(--primary);
    background: var(--accent-soft);
  }
  :global(.tool-button.low) {
    color: var(--warning);
  }
  :global(.tool-button.low[aria-pressed="true"]) {
    border-color: var(--warning);
    background: color-mix(in oklab, var(--warning) 14%, var(--paper));
  }
  .unit-toggle {
    display: inline-flex;
    margin: 0;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
  }
  .unit-toggle label {
    position: relative;
  }
  .unit-toggle input {
    position: absolute;
    opacity: 0;
    inset: 0;
    margin: 0;
    cursor: pointer;
    z-index: 1;
  }
  .unit-toggle span {
    display: inline-flex;
    align-items: center;
    min-block-size: 30px;
    padding: 0 12px;
    border-radius: calc(var(--radius-sm) - 2px);
    font-size: 12.5px;
    font-weight: 620;
    color: var(--muted);
    transition:
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .unit-toggle input:checked + span {
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }
  .unit-toggle input:focus-visible + span {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  :global(.views-details) {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  :global(.views-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-block-size: 42px;
    text-align: start;
    border: 0;
    background: transparent;
    padding: 9px 14px;
    cursor: pointer;
    font: inherit;
    font-size: 13.5px;
    font-weight: 650;
    border-radius: var(--radius-md);
    color: var(--ink);
    transition: background-color 140ms var(--ease-out);
  }
  .views-chevron {
    font-size: 13px;
    color: var(--muted);
    transition: rotate 0.16s ease;
  }
  :global(.views-trigger:hover) {
    background: var(--secondary);
  }
  :global(.views-details[data-state="open"]) .views-chevron {
    rotate: 180deg;
  }
  :global(.views-details[data-state="open"] .views-trigger) {
    border-block-end: 1px solid var(--line);
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }
  :global(.views-panel) {
    padding: 14px;
  }
  :global(.views-panel[hidden]) {
    display: none;
  }
  .message {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .message:empty {
    display: none;
  }
  .summary-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .summary {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }
  .spool-empty {
    display: grid;
    justify-items: center;
    gap: 12px;
    padding: 32px 18px;
    color: var(--muted);
    text-align: center;
    text-wrap: balance;
  }
  .spool-content .spool-empty {
    border: 1px dashed var(--line-strong);
    border-radius: 12px;
    corner-shape: squircle;
    background: var(--canvas);
  }
  .spool-empty h2 {
    color: var(--ink);
  }
  .spool-empty p {
    margin: 0;
    max-inline-size: 44ch;
    line-height: 1.5;
  }
  .spool-empty .button-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  @media (max-width: 540px) {
    .inventory-heading :global(.button) {
      min-height: 42px;
      padding-inline: 16px;
      font-size: 14px;
    }
    .spool-content :global(.tools-toggle) {
      display: inline-flex;
      justify-self: start;
      min-block-size: 40px;
    }
    .tools-row:not(.open) {
      display: none;
    }
    .action-icon {
      display: none;
    }
    .action-content {
      flex-basis: 8rem;
    }
    .inventory-action {
      padding: 10px 12px;
    }
    .tools-row :global(.tool-button) {
      min-block-size: 40px;
    }
    .unit-toggle span {
      min-block-size: 34px;
    }
    .spool-content {
      padding-inline: 12px;
    }
    .spool-toolbar,
    .tools-row {
      gap: 8px;
    }
    .spool-toolbar .search {
      min-width: 100%;
      width: 100%;
    }
    .spool-toolbar select {
      flex: 1 1 130px;
      min-width: 0;
    }
  }
</style>
