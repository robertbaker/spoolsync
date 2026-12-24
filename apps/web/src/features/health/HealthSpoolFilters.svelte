<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import {
    emptySpoolFilters,
    hasSpoolFilters,
    spoolFilterOptions,
    type SpoolFilters,
  } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let {
    rows,
    filters,
    onChange,
  }: {
    rows: readonly CommonSpool[];
    filters: SpoolFilters;
    onChange: (filters: SpoolFilters) => void;
  } = $props();

  let searchInput = $state<HTMLInputElement>();
  const facets = $derived([
    {
      field: "brand",
      label: tr("app.field.vendor"),
      all: tr("app.hf.allBrands"),
      missing: tr("app.hf.noBrand"),
      options: spoolFilterOptions(rows, "vendor"),
    },
    {
      field: "material",
      label: tr("app.field.material"),
      all: tr("app.hf.allMaterials"),
      missing: tr("app.hf.noMaterial"),
      options: spoolFilterOptions(rows, "material"),
    },
  ] as const);
  const sources = $derived.by(() => {
    const present = new Set(rows.map((spool) => spool.source));
    return SOURCE_IDS.filter((source) => present.has(source));
  });
</script>

<fieldset class="spool-filters">
  <legend class="sr-only">{tr("app.hf.legend")}</legend>
  <label class="search">
    {tr("app.rb.searchSpools")}
    <input
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      placeholder={tr("app.hf.placeholder")}
      bind:this={searchInput}
      value={filters.search}
      oninput={(event) => onChange({ ...filters, search: event.currentTarget.value })}
      onkeydown={(event) => {
        if (event.key === "Enter" && !event.isComposing) event.preventDefault();
        if (event.key === "Escape" && filters.search) {
          event.preventDefault();
          onChange({ ...filters, search: "" });
        }
      }}
    />
  </label>
  {#each facets as facet (facet.field)}
    <label>
      {facet.label}
      <select
        value={facet.options.findIndex(([key]) => key === filters[facet.field]) + 1}
        onchange={(event) =>
          onChange({
            ...filters,
            [facet.field]: facet.options[event.currentTarget.selectedIndex - 1]?.[0] ?? null,
          })
        }
      >
        <option value={0}>{facet.all}</option>
        {#each facet.options as [key, label], index (key)}
          <option value={index + 1}>{label || facet.missing}</option>
        {/each}
      </select>
    </label>
  {/each}
  <label>
    {tr("app.hf.source")}
    <select
      value={filters.source}
      onchange={(event) =>
        onChange({ ...filters, source: sources[event.currentTarget.selectedIndex - 1] ?? "" })
      }
    >
      <option value="">{tr("app.hf.allSources")}</option>
      {#each sources as source (source)}
        <option value={source}>{SOURCE_LABELS[source]}</option>
      {/each}
    </select>
  </label>
  {#if hasSpoolFilters(filters)}
    <ButtonRoot
      class="button secondary clear-filters"
      onclick={() => {
        onChange({ ...emptySpoolFilters });
        searchInput?.focus();
      }}
    >
      {tr("app.rb.clearFilters")}
    </ButtonRoot>
  {/if}
</fieldset>

<style>
  .spool-filters {
    min-inline-size: 0;
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  label {
    display: grid;
    gap: 4px;
    min-width: 0;
    font-size: 13px;
    font-weight: 650;
  }
  :is(input, select) {
    min-height: 42px;
    width: 100%;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.45rem;
    padding-inline-start: 10px;
  }
  input {
    padding-inline-end: 10px;
  }
  :global(.clear-filters) {
    grid-column: 1 / -1;
    justify-self: start;
  }
  @media (max-width: 720px) {
    .spool-filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 500px) {
    .search,
    label:last-of-type {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 340px) {
    .spool-filters {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
