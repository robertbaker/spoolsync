<script lang="ts">
  import { healthIssueLabel, tr } from "../../i18n";
  import { onMount, tick, type Snippet } from "svelte";
  import { SOURCE_LABELS, type CommonSpool, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
  import { isRunningLow } from "@spoolsync/core/core/stock";
  import { checkInventoryHealth, formatReorderList, reorderItems, spoolKey, type HealthIssue } from "@spoolsync/core/workflow";
  import { loadMatchDecisions } from "../review/match-decision-storage";
  import { readWatchlist, toggleWatched } from "../insights/snapshot-storage";
  import { readScan } from "@spoolsync/core/workflow";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import { LOW_STOCK_CHOICES, loadLowStockPercent, loadLowStockPolicy, saveLowStockPercent } from "./low-stock-storage";
  import { readPreferences, updatePreferences, type SortKey } from "../settings/preferences";
  import { sanitizeSettings, type ViewSettings } from "./saved-views";
  import { readColumns, saveColumns, type TableColumn } from "./table-columns";
  import { WINDOW_STEP, nextLimit, windowSections } from "./table-window";
  import { DISPLAY_CHANGED, formatWeight, readDisplaySettings, updateDisplaySettings, type WeightUnit } from "@spoolsync/web-shared/features/units/units";
  import { combinedCsvFile, downloadTextFile, viewCsvFile, viewJsonFile } from "./inventory-export";
  import { percentChoices } from "./low-stock-choices";
  import {
    columnLabel,
    COLUMN_SORT,
    inventoryView,
    linkedSummary,
    nextSort,
    swatchBackground,
    type TableSort,
  } from "./inventory-table";
  import { inventoryHash, sharedViewFromHash, supportedInsight } from "./view-routes";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import InventoryColumns from "./InventoryColumns.svelte";
  import InventoryLowStockRules from "./InventoryLowStockRules.svelte";
  import InventoryViews from "./InventoryViews.svelte";
  import SpoolDrawer from "./SpoolDrawer.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import WorkspaceIcon from "../shell/WorkspaceIcon.svelte";

  let { inventories, session = null, issue, stagedFixCount, recordFixes }: {
    inventories: readonly LoadResult[];
    session?: SyncSession | null;
    issue: HealthIssue | undefined;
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
  let viewsPanel = $state<ReturnType<typeof InventoryViews>>();
  let pendingShared = $state<ViewSettings | null>(null);

  const rows = $derived(inventories.flatMap((inventory) => inventory.spools));
  const affectedSpools = $derived(checkInventoryHealth(inventories).affected);
  const materials = $derived(
    [...new Set(rows.map((spool) => spool.material?.trim()).filter((value): value is string => Boolean(value)))].toSorted((a, b) => a.localeCompare(b)),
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
    sanitizeSettings({ search, lowOnly: lowActive, insight: issue ?? null, sort, group, material, minGrams, maxGrams }),
  );
  const view = $derived(
    inventoryView(rows, { search, source, issue, lowOnly: lowActive, isLow, view: settings }),
  );
  const rangeActive = $derived(Boolean(material || minGrams !== null || maxGrams !== null));
  const hasActiveFilters = $derived(Boolean(search.trim() || source || issue || lowActive || rangeActive));
  const signature = $derived(
    JSON.stringify([search, source, issue, lowActive, material, minGrams, maxGrams, group, sort, rows.length, policyRevision]),
  );
  const limit = $derived(windowState.signature === signature ? windowState.limit : WINDOW_STEP);
  const windowed = $derived(windowSections(view.sections, limit));
  const counts = $derived(inventories.map((inventory) => `${SOURCE_LABELS[inventory.source]}: ${inventory.spools.length}`).join(" · "));
  const thresholdChoices = $derived(percentChoices(LOW_STOCK_CHOICES, lowPercent));

  onMount(() => {
    const shared = sharedViewFromHash(location.hash);
    if (shared.kind !== "none") {
      history.replaceState(null, "", `${location.pathname}${location.search}${shared.hash}`);
      if (shared.kind === "view") pendingShared = shared.settings;
      else message = tr("app.inv.badLink");
    }
    const syncUnit = (): void => {
      unit = readDisplaySettings().weightUnit;
    };
    document.addEventListener(DISPLAY_CHANGED, syncUnit);
    return () => document.removeEventListener(DISPLAY_CHANGED, syncUnit);
  });

  // A shared link is applied once spools are on screen, so its filters act on real data.
  $effect(() => {
    if (!pendingShared || !rows.length || !viewsPanel) return;
    const next = pendingShared;
    pendingShared = null;
    viewsPanel.announceShared(next);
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
    applySettings({ ...settings, search: "", lowOnly: false, insight: null, material: "", minGrams: null, maxGrams: null });
  }

  function toggleSort(key: SortKey, label: string): void {
    sort = nextSort(sort, key);
    updatePreferences({ tableSort: sort ?? undefined });
    tableStatus = sort
      ? tr("app.inv.sortedBy", { column: label, direction: tr(sort.direction === "asc" ? "app.inv.ascending" : "app.inv.descending"), count: view.spools.length })
      : tr("app.inv.loadedOrder", { count: view.spools.length });
  }

  function ariaSort(key: SortKey | undefined): "ascending" | "descending" | "none" | undefined {
    if (!key) return undefined;
    if (sort?.key !== key) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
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
    downloadTextFile(format === "csv" ? viewCsvFile(view.spools, now) : viewJsonFile(view.spools, now));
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

  const spoolLabel = (spool: CommonSpool): string => spool.name || tr("app.inv.unlabelled");
</script>

<header class="inventory-heading">
  <div>
    <h1 class="page-heading">{tr("app.nav.inventory")}</h1>
    {#if inventories.length}
      <p class="page-description">{tr("app.inv.summary", { spools: rows.length, sources: inventories.length })}</p>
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
          <p>{affectedSpools ? tr("app.inv.issues", { count: affectedSpools }) : tr("app.inv.noIssues")}</p>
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

<section class="spool-panel" aria-labelledby={inventories.length ? "spools-title" : "empty-inventory-title"}>
  {#if inventories.length}<header><h2 id="spools-title">{tr("app.inv.spools")}</h2></header>{/if}
  {#if rows.length}
    <div class="spool-content">
      <div class="spool-toolbar">
        <label class="search">
          <span class="sr-only">{tr("app.inv.search")}</span>
          <WorkspaceIcon name="search" size={19} />
          <input type="search" placeholder={tr("app.inv.search")} bind:value={search} onkeydown={handleSearchKeydown} />
          {#if search}
            <button type="button" class="clear-search" aria-label={tr("app.ws.clear")} onclick={() => search = ""}>×</button>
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
          <a class="issue-filter" href="#/inventory" aria-label={tr("app.inv.clearFilter", { label: healthIssueLabel(issue) })}>{healthIssueLabel(issue)} <span aria-hidden="true">×</span></a>
        {/if}
      </div>

      <div class="tools-row" role="group" aria-label={tr("app.inv.tableTools")}>
        <label class="inline-field">
          <span>{tr("app.inv.lowAt")}</span>
          <select value={String(lowPercent)} onchange={(event) => changeThreshold(event.currentTarget.value)} aria-label={tr("app.prefs.lowStock")}>
            {#each thresholdChoices as value (value)}
              <option value={String(value)}>{tr("app.inv.percent", { percent: value })}</option>
            {/each}
          </select>
        </label>
        <ButtonRoot class="tool-button" aria-expanded={rulesOpen} aria-controls="low-stock-rules" onclick={() => rulesOpen = !rulesOpen}>{tr("app.inv.customRules")}</ButtonRoot>
        {#if lowCount > 0}
          <ToggleRoot class="tool-button low" pressed={lowActive} onPressedChange={toggleLowOnly}>{tr("app.inv.runningLow", { count: lowCount })}</ToggleRoot>
        {/if}
        <fieldset class="unit-toggle">
          <legend class="sr-only">{tr("app.inv.weightUnit")}</legend>
          <label><input type="radio" name="inventory-weight-unit" value="g" checked={unit === "g"} onchange={() => changeUnit("g")} /><span>{tr("app.inv.grams")}</span></label>
          <label><input type="radio" name="inventory-weight-unit" value="oz" checked={unit === "oz"} onchange={() => changeUnit("oz")} /><span>{tr("app.inv.ounces")}</span></label>
        </fieldset>
        <InventoryColumns {columns} onChange={changeColumns} />
        <a class="tool-button" href="#/workshop">{tr("app.nav.workshop")}</a>
        <ButtonRoot class="tool-button" aria-describedby="export-view-hint" onclick={() => exportView("csv")}>{tr("table.export.csv")}</ButtonRoot>
        <ButtonRoot class="tool-button" aria-describedby="export-view-hint" onclick={() => exportView("json")}>{tr("table.export.json")}</ButtonRoot>
        <span id="export-view-hint" class="sr-only">{tr("table.export.hint")}</span>
        <ButtonRoot class="tool-button" onclick={downloadAll}>{tr("app.inv.downloadAll")}</ButtonRoot>
        {#if lowCount > 0}
          <ButtonRoot class="tool-button" onclick={copyReorderList}>{tr("app.inv.copyReorder")}</ButtonRoot>
        {/if}
      </div>

      {#if rulesOpen}
        <InventoryLowStockRules id="low-stock-rules" spools={rows} revision={policyRevision} onChange={() => policyRevision += 1} />
      {/if}

      <Collapsible.Root class="views-details">
        <Collapsible.Trigger class="views-trigger">
          <span>{tr("app.inv.moreFilters")}</span>
          <span class="views-chevron" aria-hidden="true">▾</span>
        </Collapsible.Trigger>
        <Collapsible.Panel class="views-panel">
          <InventoryViews bind:this={viewsPanel} current={settings} onApply={applySettings} />
        </Collapsible.Panel>
      </Collapsible.Root>

      <p class="message" role="status">{message}</p>
      <p class="summary">
        {hasActiveFilters ? tr("app.inv.showingOf", { shown: view.spools.length, total: rows.length, counts }) : counts}
      </p>

      {#if view.spools.length}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="spool-table" tabindex="0" role="region" aria-label={`${tr("app.inv.spools")} (${view.spools.length})`} bind:this={tableRegion}>
          <table>
            <thead>
              <tr>
                {#each columns as column (column)}
                  {@const key = COLUMN_SORT[column]}
                  <th scope="col" class={`col-${column}`} aria-sort={ariaSort(key)}>
                    {#if key}
                      <ButtonRoot class="sort-button" onclick={() => toggleSort(key, columnLabel(column))}>
                        {columnLabel(column)}
                        <span aria-hidden="true">{sort?.key === key ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}</span>
                      </ButtonRoot>
                    {:else}
                      {columnLabel(column)}
                    {/if}
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each windowed.sections as section, sectionIndex (sectionIndex)}
                {#if section.label}
                  <tr class="group-row"><th scope="colgroup" colspan={columns.length}>{section.label} <span>({section.total})</span></th></tr>
                {/if}
                {#each section.spools as spool}
                  {@const key = spoolKey(spool)}
                  {@const low = isLow(spool)}
                  {@const watched = watchedKeys.has(key)}
                  <tr class:archived={spool.archived} onclick={(event) => handleRowClick(key, event)}>
                    {#each columns as column (column)}
                      {#if column === "name"}
                        <td class="col-name">
                          <div class="spool-name">
                            {#if !columns.includes("color")}
                              <span class="swatch" style:background={swatchBackground(spool.colors)} aria-hidden="true"></span>
                            {/if}
                            <div>
                              <a href={`#/review?spool=${encodeURIComponent(key)}`}>{spoolLabel(spool)}</a>
                              {#if spool.archived}<small>{tr("app.inv.archived")}</small>{/if}
                              {#if !columns.includes("vendor")}<small>{spool.vendor || tr("app.inv.unknownBrand")}</small>{/if}
                              <div class="row-actions">
                                <ButtonRoot
                                  class="details-button"
                                  data-open-spool={key}
                                  aria-haspopup="dialog"
                                  aria-label={tr("app.inv.detailsFor", { spool: spoolLabel(spool), service: SOURCE_LABELS[spool.source], id: spool.sourceId })}
                                  onclick={(event) => openSpool(key, event)}
                                >{tr("app.inv.details")}</ButtonRoot>
                                <ButtonRoot
                                  class="details-button"
                                  aria-pressed={watched}
                                  aria-label={tr("app.ins.watchLabel", { spool: spoolLabel(spool) })}
                                  onclick={() => toggleRowWatch(key)}
                                >{watched ? tr("app.ins.watching") : tr("app.ins.watch")}</ButtonRoot>
                              </div>
                            </div>
                          </div>
                        </td>
                      {:else if column === "source"}
                        <td>{SOURCE_LABELS[spool.source]}</td>
                      {:else if column === "id"}
                        <td class="mono" title={spool.sourceId}>{spool.sourceId}</td>
                      {:else if column === "vendor"}
                        <td>{spool.vendor || "—"}</td>
                      {:else if column === "material"}
                        <td>{spool.material || "—"}</td>
                      {:else if column === "color"}
                        <td>
                          {#if spool.colors.length}
                            <span class="swatches" title={spool.colors.map((color) => `#${color}`).join(", ")}>
                              {#each spool.colors.slice(0, 4) as color, index (index)}
                                <span class="dot" style:background={`#${color}`}></span>
                              {/each}
                              <span class="sr-only">{spool.colors.map((color) => `#${color}`).join(", ")}</span>
                            </span>
                          {:else}—{/if}
                        </td>
                      {:else if column === "remaining"}
                        <td class="remaining-cell">
                          {formatWeight(spool.remainingWeight, unit)}
                          {#if spool.initialWeight !== null}<small>{tr("app.inv.of", { weight: formatWeight(spool.initialWeight, unit) })}</small>{/if}
                          {#if low}<span class="low-pill">{tr("app.inv.low")}</span>{/if}
                        </td>
                      {:else if column === "location"}
                        <td>{spool.location || "—"}</td>
                      {:else}
                        <td class="linked">{linkedSummary(spool)}</td>
                      {/if}
                    {/each}
                  </tr>
                {/each}
              {/each}
            </tbody>
          </table>
        </div>
        <footer class="spool-window">
          <span>{tr("table.window.status", { shown: windowed.shown, total: windowed.total })}</span>
          {#if windowed.shown < windowed.total}
            <div class="button-row">
              <ButtonRoot class="button secondary" onclick={() => showMore(false)}>{tr("table.window.more", { count: Math.min(WINDOW_STEP, windowed.total - windowed.shown) })}</ButtonRoot>
              <ButtonRoot class="button secondary" onclick={() => showMore(true)}>{tr("table.window.all")}</ButtonRoot>
            </div>
          {/if}
        </footer>
        <p class="sr-only" role="status" aria-live="polite">{tableStatus}</p>
      {:else}
        <div class="spool-empty" role="status">
          <p>{tr("app.inv.noMatch")}</p>
          {#if hasActiveFilters}
            <ButtonRoot class="button secondary" onclick={clearFilters}>{tr("app.inv.clearFilters")}</ButtonRoot>
          {/if}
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
        <ButtonRoot class="button secondary" onclick={async () => { sampleStatus = await tryLoadSampleInventories(); }}>{tr("app.load.start.trySamples")}</ButtonRoot>
      </div>
      {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
    </div>
  {/if}
</section>

<SpoolDrawer {inventories} {session} openKey={drawerKey} {unit} {recordFixes} onClose={closeDrawer} />

<style>
  .inventory-heading { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
  .inventory-heading :global(.button) { min-height:46px; padding-inline:22px; font-size:15px; }
  .inventory-actions { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,25rem),1fr)); margin-block:20px 16px; overflow:clip; border:1px solid var(--line); border-radius:10px; background:var(--paper); }
  .inventory-action { display:flex; flex-wrap:wrap; align-items:center; gap:12px; padding:14px 16px; }
  .inventory-action + .inventory-action { box-shadow:-1px -1px 0 var(--line); }
  .action-icon { display:grid; place-items:center; flex:none; inline-size:38px; block-size:38px; border-radius:8px; color:var(--accent-text); background:var(--accent-soft); }
  .action-icon.health { color:var(--info); background:color-mix(in oklab, var(--info) 12%, var(--paper)); }
  .action-content { flex:1 1 10rem; min-inline-size:0; }
  .action-content h2 { margin:0; font-size:15px; font-weight:700; }
  .spool-panel h2 { font-size:clamp(18px,1.55vw,22px); line-height:1.2; font-weight:750; letter-spacing:-.03em; margin:0; }
  .action-content p, .staged-fixes p { margin:3px 0 0; color:var(--muted); font-size:13.5px; line-height:1.45; }
  .inventory-action :global(.button), .staged-fixes :global(.button) { min-height:40px; padding-inline:14px; font-size:13.5px; }
  .staged-fixes { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-block-end:16px; padding:12px 16px; border:1px solid var(--line); border-radius:10px; background:var(--accent-soft); }
  .inventory-heading + .spool-panel { margin-block-start:20px; }
  .spool-panel { min-inline-size:0; max-inline-size:100%; border:1px solid var(--line); border-radius:14px; corner-shape:squircle; background:var(--paper); }
  .spool-panel > header { padding:15px 18px; border-block-end:1px solid var(--line); }
  .spool-content { display:grid; grid-template-columns:minmax(0, 1fr); gap:12px; padding:14px 18px 10px; min-inline-size:0; }
  .spool-toolbar, .tools-row { display:flex; flex-wrap:wrap; gap:6px 4px; align-items:center; }
  .spool-toolbar input, .spool-toolbar select, .inline-field select { min-height:40px; border:1px solid var(--line-strong); border-radius:8px; background:var(--canvas); color:var(--ink); padding-block:0.45rem; padding-inline-start:12px; font-size:14px; line-height:1.35; }
  .spool-toolbar input { padding-inline-end:12px; }
  .spool-toolbar select { min-width:156px; max-width:100%; }
  .spool-toolbar input:focus-visible, .spool-toolbar select:focus-visible, .inline-field select:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  .spool-toolbar .search { display:flex; align-items:center; position:relative; width:min(100%,300px); color:var(--muted); }
  .search :global(svg) { position:absolute; inset-inline-start:12px; pointer-events:none; }
  .search input { width:100%; padding-inline:38px 36px; color:var(--ink); }
  .search .clear-search { position:absolute; inset-block:50%; inset-inline-end:6px; transform:translateY(-50%); display:grid; place-items:center; inline-size:28px; block-size:28px; border:0; border-radius:6px; background:transparent; color:var(--muted); font:inherit; font-size:16px; cursor:pointer; }
  .search .clear-search:hover { background:var(--secondary); color:var(--ink); }
  .tools-row a.tool-button { text-decoration:none; }
  .issue-filter { display:inline-flex; align-items:center; gap:6px; min-height:34px; padding:4px 12px; border:1px solid color-mix(in oklab, var(--primary) 38%, var(--line)); border-radius:999px; background:var(--accent-soft); color:var(--accent-text); font-size:13px; font-weight:640; text-decoration:none; }
  .issue-filter:hover { background:color-mix(in oklab, var(--primary) 20%, var(--paper)); border-color:var(--primary); }
  .inline-field { display:inline-flex; align-items:center; gap:8px; color:var(--muted); font-size:13px; font-weight:600; }
  .inline-field select { min-height:36px; padding-block:0.35rem; padding-inline-start:10px; }
  :global(.tool-button) { display:inline-flex; align-items:center; min-block-size:32px; padding:0 7px; border:1px solid var(--line-strong); border-radius:8px; background:var(--canvas); color:var(--ink); font-size:11.5px; font-weight:600; cursor:pointer; }
  :global(.tool-button:hover) { background:var(--secondary); }
  :global(.tool-button:focus-visible), :global(.sort-button:focus-visible), :global(.details-button:focus-visible), :global(.views-trigger:focus-visible) { outline:2px solid var(--primary); outline-offset:2px; }
  :global(.tool-button[aria-expanded="true"]), :global(.tool-button[aria-pressed="true"]) { border-color:var(--primary); background:var(--accent-soft); }
  :global(.tool-button.low) { color:var(--warning); }
  :global(.tool-button.low[aria-pressed="true"]) { border-color:var(--warning); background:color-mix(in oklab, var(--warning) 14%, var(--paper)); }
  .unit-toggle { display:inline-flex; margin:0; padding:2px; border:1px solid var(--line-strong); border-radius:9px; background:var(--canvas); }
  .unit-toggle label { position:relative; }
  .unit-toggle input { position:absolute; opacity:0; inset:0; margin:0; cursor:pointer; }
  .unit-toggle span { display:inline-flex; align-items:center; min-block-size:28px; padding:0 8px; border-radius:7px; font-size:12px; font-weight:600; color:var(--muted); }
  .unit-toggle input:checked + span { background:var(--paper); color:var(--ink); box-shadow:0 0 0 1px var(--line-strong); }
  .unit-toggle input:focus-visible + span { outline:2px solid var(--primary); outline-offset:1px; }
  :global(.views-details) { border:1px solid var(--line); border-radius:12px; corner-shape:squircle; background:var(--canvas); }
  :global(.views-trigger) { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; text-align:start; border:0; background:transparent; padding:10px 14px; cursor:pointer; font:inherit; font-size:14px; font-weight:650; border-radius:12px; color:var(--ink); }
  .views-chevron { font-size:12px; color:var(--muted); transition:transform .16s ease; }
  :global(.views-details[data-state="open"]) .views-chevron { transform:rotate(180deg); }
  :global(.views-details[data-state="open"] .views-trigger) { border-block-end:1px solid var(--line); border-end-start-radius:0; border-end-end-radius:0; }
  :global(.views-panel) { padding:14px; }
  :global(.views-panel[hidden]) { display:none; }
  .message { margin:0; color:var(--muted); font-size:13px; }
  .message:empty { display:none; }
  .summary { margin:0; color:var(--muted); font-size:13px; font-variant-numeric:tabular-nums; }
  .spool-table { position:relative; min-inline-size:0; overflow-x:auto; max-inline-size:100%; scrollbar-gutter:stable; }
  .spool-table:focus-visible { outline:2px solid var(--primary); outline-offset:2px; border-radius:8px; }
  .spool-table table { width:100%; border-collapse:collapse; text-align:start; }
  th, td { padding:10px 7px; border-block-end:1px solid var(--line); text-align:start; overflow-wrap:break-word; hyphens:manual; font-size:14.5px; vertical-align:middle; }
  th:last-child, td:last-child { padding-inline-end:14px; }
  th { color:var(--muted); font-size:13px; font-weight:650; white-space:nowrap; }
  th.col-name { min-inline-size:11rem; }
  tbody tr:not(.group-row) { cursor:pointer; }
  tbody tr:hover { background:var(--secondary); }
  .row-actions { display:flex; flex-wrap:wrap; gap:6px; margin-top:4px; }
  :global(.details-button[aria-pressed="true"]) { border-color:var(--primary); background:var(--accent-soft); color:var(--accent-text); }
  tr.archived td { color:var(--muted); }
  .group-row th { padding-block:8px; background:var(--secondary); color:var(--ink); font-size:13px; font-weight:700; }
  .group-row span { color:var(--muted); font-weight:500; }
  :global(.sort-button) { display:inline-flex; align-items:center; gap:6px; padding:2px 4px; margin-inline-start:-4px; border:0; border-radius:6px; background:none; color:inherit; font:inherit; cursor:pointer; }
  :global(.sort-button:hover) { color:var(--ink); }
  :global(.sort-button span) { font-size:10px; opacity:.7; }
  .spool-name { display:flex; align-items:center; gap:14px; }
  .swatch { flex:none; width:34px; height:34px; border:1px solid color-mix(in oklab, var(--ink) 28%, transparent); border-radius:50%; background:var(--canvas); }
  .spool-name a { font-weight:700; text-decoration:none; }
  .spool-name a:hover { color:var(--accent-text); text-decoration:underline; text-underline-offset:3px; }
  .spool-name small, .remaining-cell small { display:block; color:var(--muted); font-size:12.5px; }
  :global(.details-button) { display:inline-flex; margin-block-start:4px; padding:2px 8px; border:1px solid var(--line-strong); border-radius:6px; background:var(--canvas); color:var(--ink); font-size:12px; font-weight:600; cursor:pointer; }
  :global(.details-button:hover) { border-color:var(--primary); background:var(--accent-soft); }
  .mono { font-family:ui-monospace, monospace; font-size:12.5px; max-inline-size:10rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .swatches { display:inline-flex; gap:4px; }
  .dot { inline-size:16px; block-size:16px; border:1px solid color-mix(in oklab, var(--ink) 28%, transparent); border-radius:50%; }
  .linked { font-size:12.5px; color:var(--muted); }
  .remaining-cell { font-variant-numeric:tabular-nums; white-space:nowrap; }
  .low-pill { display:inline-block; margin-block-start:4px; padding:1px 8px; border-radius:999px; background:color-mix(in oklab, var(--warning) 16%, var(--paper)); color:var(--warning); font-size:12px; font-weight:650; }
  .spool-window { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:4px 8px; color:var(--muted); font-size:13px; font-variant-numeric:tabular-nums; }
  .spool-empty { display:grid; justify-items:start; gap:10px; padding:24px 18px; color:var(--muted); }
  .spool-empty h2 { color:var(--ink); }
  .spool-empty p { margin:0; }
  @media(max-width:540px) {
    .inventory-heading :global(.button) { min-height:42px; padding-inline:16px; font-size:14px; }
    .spool-content { padding-inline:12px; }
    .spool-toolbar, .tools-row { gap:8px; }
    .spool-toolbar .search { min-width:100%; width:100%; }
    .spool-toolbar select { flex:1 1 130px; min-width:0; }
    .swatch { width:28px; height:28px; }
  }
</style>
