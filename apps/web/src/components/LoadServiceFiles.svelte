<script lang="ts">
  import type { SourceId } from "@spoolsync/core/core/model";
  import { readPreferences, updatePreferences } from "~/lib/preferences";
  import type { ServiceView } from "~/lib/services";
  import { matchesSourceFilter, SOURCE_FILTERS, type SourceFilter } from "../lib/load-sources";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  /**
   * Every service that reads a file, recently used first, with its own picker (so its `accept` only
   * offers that service's formats) and where to find its export. An alternative to auto-detection.
   */
  let { services, loaded, onFiles }: {
    /** Already in display order; the screen orders it once when it opens. */
    services: readonly ServiceView[];
    loaded: ReadonlySet<SourceId>;
    onFiles: (source: SourceId, files: FileList | null) => void;
  } = $props();

  let query = $state("");
  let filter = $state<SourceFilter>(readPreferences().sourceFilter ?? "all");
  let openHelp = $state<SourceId | null>(null);
  const inputs: Partial<Record<SourceId, HTMLInputElement>> = {};

  const visible = $derived(services.filter((service) => matchesSourceFilter(service, filter, query, loaded)));

  function chooseFilter(value: SourceFilter): void {
    filter = value;
    updatePreferences({ sourceFilter: value === "all" ? undefined : value });
  }

  function clearSearch(): void {
    query = "";
    chooseFilter("all");
  }

  function onChange(source: SourceId, event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    onFiles(source, input.files);
    input.value = "";
  }
</script>

<div class="service-files">
  <p class="intro">Choose a file for one service when you already know where it came from.</p>
  <search class="service-search">
    <label class="search-field">
      <span class="visually-hidden">Search services</span>
      <input
        type="search"
        bind:value={query}
        placeholder="Search services or formats"
        autocomplete="off"
        onkeydown={(event) => { if (event.key === "Escape" && query) { event.preventDefault(); query = ""; } }}
      />
    </label>
    <div class="chips" role="group" aria-label="Show services">
      {#each SOURCE_FILTERS as chip (chip.value)}
        <ToggleRoot class="chip" pressed={filter === chip.value} onPressedChange={() => chooseFilter(chip.value)}>{chip.label}</ToggleRoot>
      {/each}
    </div>
  </search>
  <p class="count" role="status">{visible.length} of {services.length} shown</p>

  {#if visible.length}
    <ul class="service-list">
      {#each visible as service (service.id)}
        <li>
          <div class="service-row">
            <span class="service-name">
              <strong>{service.name}</strong>
              <span class="formats">{service.formats.join(", ").toUpperCase()}</span>
            </span>
            {#if loaded.has(service.id)}<span class="loaded-tag">In use</span>{/if}
            <span class="row-actions">
              <ButtonRoot
                class="row-button"
                aria-expanded={openHelp === service.id}
                aria-controls={`${service.id}-export-help`}
                aria-label={`How to export from ${service.name}`}
                onclick={() => openHelp = openHelp === service.id ? null : service.id}
              >How to export</ButtonRoot>
              <ButtonRoot class="row-button strong" aria-label={`Choose a ${service.name} file`} onclick={() => inputs[service.id]?.click()}>Choose file</ButtonRoot>
            </span>
            <input
              bind:this={inputs[service.id]}
              class="visually-hidden"
              type="file"
              tabindex="-1"
              accept={service.accept}
              aria-label={`Choose ${service.name} export file`}
              onchange={(event) => onChange(service.id, event)}
            />
          </div>
          <div id={`${service.id}-export-help`} class="how" hidden={openHelp !== service.id}>
            {#if openHelp === service.id}<p>{service.how}</p>{/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No services match. <ButtonRoot class="link" onclick={clearSearch}>Show all services</ButtonRoot></p>
  {/if}
</div>

<style>
  .service-files { display: grid; gap: .6rem; margin-block-start: .75rem; }
  p { margin: 0; }
  .intro, .count { color: var(--muted); font-size: .8rem; }
  .service-search { display: flex; flex-wrap: wrap; gap: .5rem .75rem; align-items: center; }
  .search-field { flex: 1 1 14rem; }
  .search-field input { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .85rem; inline-size: 100%; min-block-size: 42px; padding: .5rem .7rem; }
  .chips { display: flex; flex-wrap: wrap; gap: .35rem; }
  :global(.chip) { background: var(--paper); border: 1px solid var(--line); border-radius: 999px; color: var(--muted); cursor: pointer; font: inherit; font-size: .76rem; font-weight: 600; min-block-size: 36px; padding: .3rem .8rem; }
  :global(.chip[aria-pressed="true"]) { background: var(--accent-soft); border-color: var(--primary); color: var(--accent-text); }
  .service-files :global(.service-list) { display: grid; gap: 0; grid-template-columns: 1fr; list-style: none; margin: 0; padding: 0; }
  .service-files :global(.service-list > li) { border-block-end: 1px solid var(--line); display: block; min-block-size: 0; padding: .35rem .3rem; }
  .service-row { align-items: center; display: flex; flex-wrap: wrap; gap: .4rem .75rem; min-block-size: 44px; }
  .service-name { display: flex; flex: 1 1 12rem; flex-wrap: wrap; align-items: baseline; gap: .15rem .6rem; min-inline-size: 0; }
  .service-name strong { font-size: .84rem; font-weight: 620; }
  .formats { color: var(--muted); font-size: .7rem; font-weight: 600; letter-spacing: .04em; }
  .loaded-tag { background: var(--accent-soft); border-radius: 999px; color: var(--accent-text); font-size: .7rem; font-weight: 650; padding: .15rem .55rem; }
  .row-actions { display: flex; flex-wrap: wrap; gap: .35rem; }
  :global(.row-button) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-size: .76rem; font-weight: 620; min-block-size: 36px; padding: .3rem .65rem; }
  :global(.row-button:hover), :global(.chip:hover) { border-color: var(--primary); }
  :global(.row-button.strong) { background: var(--ink); border-color: var(--ink); color: var(--paper); }
  :global(.row-button[aria-expanded="true"]) { background: var(--accent-soft); border-color: var(--primary); }
  .how p { color: var(--muted); font-size: .8rem; line-height: 1.5; max-inline-size: 68ch; padding: .2rem 0 .5rem; }
  .empty { color: var(--muted); font-size: .84rem; }
  :global(.link) { background: none; border: 0; color: var(--accent-text); cursor: pointer; font: inherit; font-weight: 640; padding: .3rem; text-decoration: underline; }
  :global(.chip:focus-visible), :global(.row-button:focus-visible), :global(.link:focus-visible), .search-field input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .visually-hidden { clip-path: inset(50%); block-size: 1px; inline-size: 1px; overflow: hidden; position: absolute; white-space: nowrap; }
</style>
