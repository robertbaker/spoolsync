<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import { emptySpoolFilters, hasSpoolFilters, spoolFilterOptions, type SpoolFilters } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { rows, filters, onChange }: {
    rows: readonly CommonSpool[];
    filters: SpoolFilters;
    onChange: (filters: SpoolFilters) => void;
  } = $props();

  let searchInput = $state<HTMLInputElement>();
  const facets = $derived([
    { field: "brand", label: "Brand", all: "All brands", missing: "No brand", options: spoolFilterOptions(rows, "vendor") },
    { field: "material", label: "Material", all: "All materials", missing: "No material", options: spoolFilterOptions(rows, "material") },
  ] as const);
  const sources = $derived.by(() => {
    const present = new Set(rows.map((spool) => spool.source));
    return SOURCE_IDS.filter((source) => present.has(source));
  });
</script>

<fieldset class="spool-filters">
  <legend class="sr-only">Filter eligible spools</legend>
  <label class="search">
    Search spools
    <input type="search" placeholder="Name, brand, or material" bind:this={searchInput} value={filters.search}
      oninput={(event) => onChange({ ...filters, search: event.currentTarget.value })}
      onkeydown={(event) => { if (event.key === "Enter" && !event.isComposing) event.preventDefault(); }}
    />
  </label>
  {#each facets as facet (facet.field)}
    <label>
      {facet.label}
      <select
        value={facet.options.findIndex(([key]) => key === filters[facet.field]) + 1}
        onchange={(event) => onChange({ ...filters, [facet.field]: facet.options[event.currentTarget.selectedIndex - 1]?.[0] ?? null })}
      >
        <option value={0}>{facet.all}</option>
        {#each facet.options as [key, label], index (key)}
          <option value={index + 1}>{label || facet.missing}</option>
        {/each}
      </select>
    </label>
  {/each}
  <label>
    Source
    <select value={filters.source} onchange={(event) => onChange({ ...filters, source: sources[event.currentTarget.selectedIndex - 1] ?? "" })}>
      <option value="">All sources</option>
      {#each sources as source (source)}
        <option value={source}>{SOURCE_LABELS[source]}</option>
      {/each}
    </select>
  </label>
  {#if hasSpoolFilters(filters)}
    <ButtonRoot class="button secondary clear-filters" onclick={() => {
      onChange({ ...emptySpoolFilters });
      searchInput?.focus();
    }}>Clear filters</ButtonRoot>
  {/if}
</fieldset>

<style>
  .spool-filters { min-inline-size: 0; width: 100%; display: grid; grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr)); gap: 10px; }
  label { display: grid; gap: 4px; min-width: 0; font-size: 13px; font-weight: 650; }
  :is(input, select) { min-height: 42px; width: 100%; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 10px; }
  :global(.clear-filters) { grid-column: 1 / -1; justify-self: start; }
  @media (max-width: 720px) { .spool-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 500px) { .search { grid-column: 1 / -1; } }
</style>
