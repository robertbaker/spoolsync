<script lang="ts">
  import { SOURCE_LABELS, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
  import { HEALTH_LABELS, matchesSpoolSearch, spoolIssues, spoolKey, type HealthIssue } from "@spoolsync/core/workflow";
  import { formatWeight } from "~/lib/units";
  import { ButtonRoot } from "./starwind-primitives/button";
  import WorkspaceIcon from "./WorkspaceIcon.svelte";

  let { inventories, issue }: {
    inventories: readonly LoadResult[];
    issue: HealthIssue | undefined;
  } = $props();

  const PAGE_SIZE = 25;
  let search = $state("");
  let source = $state<SourceId | "">("");
  let material = $state("");
  let page = $state(0);
  const rows = $derived(inventories.flatMap((inventory) => inventory.spools));
  const materials = $derived(
    [...new Set(rows.map((spool) => spool.material?.trim()).filter((value): value is string => Boolean(value)))].toSorted((a, b) => a.localeCompare(b)),
  );
  const filtered = $derived.by(() => {
    const query = search.trim().toLocaleLowerCase();
    return rows.filter((spool) =>
      (!source || spool.source === source) &&
      (!material || spool.material?.trim() === material) &&
      (!issue || spoolIssues(spool).includes(issue)) &&
      matchesSpoolSearch(spool, query),
    );
  });
  const hasActiveFilters = $derived(Boolean(search.trim() || source || material || issue));
  const lastPage = $derived(Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  const currentPage = $derived(Math.min(page, lastPage));
  const start = $derived(currentPage * PAGE_SIZE);

  function swatchBackground(colors: readonly string[]): string | undefined {
    const palette = colors.slice(0, 4).filter(Boolean);
    if (!palette.length) return undefined;
    if (palette.length === 1) return `#${palette[0]}`;
    const step = 360 / palette.length;
    const stops = palette.map((hex, index) => `#${hex} ${index * step}deg ${(index + 1) * step}deg`);
    return `conic-gradient(${stops.join(", ")})`;
  }

  function clearFilters(): void {
    search = "";
    source = "";
    material = "";
    page = 0;
    if (issue) location.hash = "#/inventory";
  }
</script>

<header class="inventory-heading">
  <div>
    <h1 class="page-heading">Inventory</h1>
    <p class="page-description">Browse your spools, spot data issues, and sync across services.</p>
  </div>
  <a class="button" href="#/load">Add sources</a>
</header>

<div class="inventory-actions">
  <section class="inventory-action">
    <div class="action-icon"><WorkspaceIcon name="compare" size={27} /></div>
    <div class="action-content">
      <h2>Sync inventories</h2>
      <p>Compare records across sources and review changes before applying.</p>
      <a class="button outline" href="#/review">Review differences</a>
    </div>
  </section>
  <section class="inventory-action">
    <div class="action-icon health"><WorkspaceIcon name="health" size={27} /></div>
    <div class="action-content">
      <h2>Check inventory health</h2>
      <p>Find missing details, invalid weights, and low stock.</p>
      <a class="button outline" href="#/tools">Check inventory</a>
    </div>
  </section>
</div>

<section class="spool-panel" aria-labelledby="spools-title">
  <header><h2 id="spools-title">Spools</h2></header>
  {#if rows.length}
    <div class="spool-content">
      <div class="spool-toolbar">
        <label class="search">
          <span class="sr-only">Search spools</span>
          <WorkspaceIcon name="search" size={19} />
          <input type="search" placeholder="Search spools" bind:value={search} oninput={() => page = 0} />
        </label>
        <label>
          <span class="sr-only">Filter by source</span>
          <select bind:value={source} onchange={() => page = 0}>
            <option value="">All sources</option>
            {#each inventories as inventory (inventory.source)}
              <option value={inventory.source}>{SOURCE_LABELS[inventory.source]}</option>
            {/each}
          </select>
        </label>
        {#if materials.length > 1}
          <label>
            <span class="sr-only">Filter by material</span>
            <select bind:value={material} onchange={() => page = 0}>
              <option value="">All materials</option>
              {#each materials as item (item)}
                <option value={item}>{item}</option>
              {/each}
            </select>
          </label>
        {/if}
        {#if issue}
          <a class="issue-filter" href="#/inventory" aria-label={`Clear filter: ${HEALTH_LABELS[issue]}`}>{HEALTH_LABELS[issue]} <span aria-hidden="true">×</span></a>
        {/if}
      </div>
      {#if filtered.length}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="spool-table" tabindex="0" role="region" aria-labelledby="spools-title">
          <table>
            <thead><tr><th scope="col">Spool</th><th scope="col">Material</th><th scope="col">Source</th><th scope="col">Remaining</th></tr></thead>
            <tbody>
              {#each filtered.slice(start, start + PAGE_SIZE) as spool}
                {@const swatch = swatchBackground(spool.colors)}
                <tr>
                  <td>
                    <div class="spool-name">
                      <span class="swatch" style:background={swatch} aria-hidden="true"></span>
                      <div>
                        <a href={`#/review?spool=${encodeURIComponent(spoolKey(spool))}`}>{spool.name || "Unlabelled spool"}</a>
                        <small>{spool.vendor || "Unknown brand"}</small>
                        <small class="mobile-metadata">{[spool.material, SOURCE_LABELS[spool.source]].filter(Boolean).join(" · ")}</small>
                      </div>
                    </div>
                  </td>
                  <td>{spool.material || "—"}</td>
                  <td>{SOURCE_LABELS[spool.source]}</td>
                  <td class="remaining-cell">{formatWeight(spool.remainingWeight)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <footer class="spool-pagination">
          <span role="status">{start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} of {filtered.length} spools</span>
          {#if lastPage}
            <div class="button-row">
              <ButtonRoot class="button secondary" disabled={currentPage === 0} onclick={() => page = currentPage - 1}>Previous</ButtonRoot>
              <ButtonRoot class="button secondary" disabled={currentPage === lastPage} onclick={() => page = currentPage + 1}>Next</ButtonRoot>
            </div>
          {/if}
        </footer>
      {:else}
        <div class="spool-empty" role="status">
          <p>No spools match these filters.</p>
          {#if hasActiveFilters}
            <ButtonRoot class="button secondary" onclick={clearFilters}>Clear filters</ButtonRoot>
          {/if}
        </div>
      {/if}
    </div>
  {:else if inventories.length}
    <p class="spool-empty">The loaded sources contain no spools.</p>
  {:else}
    <div class="spool-empty">
      <strong>No inventories loaded</strong>
      <p>Add an export file or connect a supported service to get started.</p>
      <a class="button secondary" href="#/load">Load inventories</a>
    </div>
  {/if}
</section>

<style>
  .inventory-heading { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
  .inventory-heading :global(.button) { min-height:46px; padding-inline:22px; font-size:15px; }
  .inventory-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; margin-block:26px 24px; }
  .inventory-action { display:grid; grid-template-columns:auto 1fr; align-items:start; gap:18px; background:var(--paper); border:1px solid var(--line); border-radius:14px; corner-shape:squircle; padding:20px; }
  .action-icon { display:grid; place-items:center; inline-size:56px; block-size:54px; border-radius:13px; corner-shape:squircle; color:var(--accent-text); background:var(--orange-soft); }
  .action-icon.health { color:var(--info); background:color-mix(in oklab, var(--info) 15%, var(--paper)); }
  .action-content { display:grid; justify-items:start; grid-template-rows:auto 1fr auto; min-width:0; height:100%; }
  .action-content h2, .spool-panel h2 { font-size:clamp(18px,1.55vw,22px); line-height:1.2; font-weight:750; letter-spacing:-.03em; margin:0; }
  .action-content p { color:var(--muted); font-size:14.5px; line-height:1.5; margin-block:6px 14px; }
  .action-content :global(.button) { font-size:14px; font-weight:640; }
  .spool-panel { border:1px solid var(--line); border-radius:14px; corner-shape:squircle; background:var(--paper); }
  .spool-panel header { padding:15px 18px; border-block-end:1px solid var(--line); }
  .spool-content { padding:14px 18px 10px; }
  .spool-toolbar { display:flex; flex-wrap:wrap; gap:10px 12px; align-items:center; margin-block-end:12px; }
  .spool-toolbar input, .spool-toolbar select { min-height:40px; border:1px solid var(--line-strong); border-radius:8px; background:var(--canvas); color:var(--ink); padding:0 12px; font-size:14px; }
  .spool-toolbar select { min-width:156px; max-width:100%; }
  .spool-toolbar .search { display:flex; align-items:center; position:relative; width:min(100%,300px); color:var(--muted); }
  .search :global(svg) { position:absolute; inset-inline-start:12px; pointer-events:none; }
  .search input { width:100%; padding-inline-start:38px; color:var(--ink); }
  .issue-filter { display:inline-flex; align-items:center; gap:6px; min-height:34px; padding:4px 12px; border:1px solid color-mix(in oklab, var(--primary) 38%, var(--line)); border-radius:999px; background:var(--accent-soft); color:var(--accent-text); font-size:13px; font-weight:640; text-decoration:none; }
  .issue-filter:hover { background:color-mix(in oklab, var(--primary) 20%, var(--paper)); border-color:var(--primary); }
  .spool-table { container-type:inline-size; overflow-x:auto; max-inline-size:100%; }
  .spool-table:focus-visible { outline:2px solid var(--primary); outline-offset:2px; border-radius:8px; }
  .spool-table table { width:100%; border-collapse:collapse; table-layout:fixed; text-align:start; }
  th, td { padding:11px 8px; border-block-end:1px solid var(--line); text-align:start; overflow-wrap:anywhere; font-size:15px; }
  th { color:var(--muted); font-size:13px; font-weight:650; }
  tbody tr:hover { background:var(--secondary); }
  th:first-child { width:40%; }
  .spool-name { display:flex; align-items:center; gap:14px; }
  .swatch { flex:none; width:38px; height:38px; border:1px solid rgb(0 0 0 / 0.14); border-radius:50%; background:var(--canvas); }
  .spool-name a { font-weight:700; text-decoration:none; }
  .spool-name a:hover { color:var(--accent-text); text-decoration:underline; text-underline-offset:3px; }
  .spool-name small { display:block; color:var(--muted); font-size:13px; }
  .spool-name .mobile-metadata { display:none; }
  .spool-pagination { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:10px 8px 4px; color:var(--muted); font-size:13px; font-variant-numeric:tabular-nums; }
  .remaining-cell { font-variant-numeric:tabular-nums; }
  .spool-empty { display:grid; justify-items:start; gap:10px; padding:24px 18px; color:var(--muted); }
  .spool-empty strong { color:var(--ink); }
  .spool-empty p { margin:0; }
  @media(max-width:820px) {
    .inventory-actions { grid-template-columns:1fr; gap:12px; margin-block:20px; }
    .inventory-action { padding:16px; gap:14px; }
    .action-icon { inline-size:46px; block-size:46px; }
  }
  @container (width < 520px) {
    th:first-child { width:72%; }
    th:nth-child(2), th:nth-child(3), td:nth-child(2), td:nth-child(3) { display:none; }
    .spool-name .mobile-metadata { display:block; }
    .swatch { width:30px; height:30px; }
  }
  @media(max-width:540px) {
    .inventory-heading :global(.button) { min-height:42px; padding-inline:16px; font-size:14px; }
    .action-content p { font-size:13.5px; margin-block:4px 10px; }
    .action-content :global(.button) { min-height:38px; padding-inline:14px; font-size:13px; }
    .spool-content { padding-inline:12px; }
    .spool-toolbar { gap:8px; }
    .spool-toolbar .search { min-width:100%; width:100%; }
    .spool-toolbar select { flex:1 1 130px; min-width:0; }
  }
</style>
