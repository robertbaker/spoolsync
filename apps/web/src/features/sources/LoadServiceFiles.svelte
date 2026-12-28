<script lang="ts">
  import type { SourceId } from "@spoolsync/core/core/model";
  import type { ServiceView } from "@spoolsync/web-shared/features/services/services";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";
  import { readPreferences, updatePreferences } from "../settings/preferences";
  import { matchesSourceFilter, SOURCE_FILTERS, type SourceFilter } from "./load-sources";

  /**
   * Every service that reads a file, recently used first, with its own picker (so its `accept` only
   * offers that service's formats) and where to find its export. An alternative to auto-detection.
   */
  let {
    services,
    loaded,
    onFiles,
  }: {
    /** Already in display order; the screen orders it once when it opens. */
    services: readonly ServiceView[];
    loaded: ReadonlySet<SourceId>;
    onFiles: (source: SourceId, files: FileList | null) => void;
  } = $props();

  let query = $state("");
  let filter = $state<SourceFilter>(readPreferences().sourceFilter ?? "all");
  let openHelp = $state<SourceId | null>(null);
  const inputs: Partial<Record<SourceId, HTMLInputElement>> = {};

  const visible = $derived(
    services.filter((service) => matchesSourceFilter(service, filter, query, loaded)),
  );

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
  <p class="intro">{tr("app.load.svc.intro")}</p>
  <search class="service-search">
    <label class="search-field">
      <span class="visually-hidden">{tr("app.load.svc.search")}</span>
      <input
        type="search"
        enterkeyhint="search"
        bind:value={query}
        placeholder={tr("app.load.svc.placeholder")}
        autocomplete="off"
        onkeydown={(event) => {
          if (event.key === "Escape" && query) {
            event.preventDefault();
            query = "";
          }
        }}
      />
    </label>
    <div class="chips" role="group" aria-label={tr("app.load.svc.show")}>
      {#each SOURCE_FILTERS as chip (chip)}
        <ToggleRoot
          class="chip"
          pressed={filter === chip}
          onPressedChange={() => chooseFilter(chip)}
        >
          {tr(`app.load.svc.filter.${chip}`)}
        </ToggleRoot>
      {/each}
    </div>
  </search>
  <p class="count" role="status">
    {tr("app.load.svc.count", { shown: visible.length, total: services.length })}
  </p>

  {#if visible.length}
    <ul class="service-list">
      {#each visible as service (service.id)}
        <li>
          <div class="service-row">
            <span class="service-name">
              <strong>{service.name}</strong>
              <span class="formats">{service.formats.join(", ").toUpperCase()}</span>
            </span>
            {#if loaded.has(service.id)}
              <span class="loaded-tag">{tr("app.load.svc.inUse")}</span>
            {/if}
            <span class="row-actions">
              <ButtonRoot
                class="row-button"
                aria-expanded={openHelp === service.id}
                aria-controls={`${service.id}-export-help`}
                aria-label={tr("app.load.svc.howLabel", { service: service.name })}
                onclick={() => (openHelp = openHelp === service.id ? null : service.id)}
              >
                {tr("app.load.svc.how")}
              </ButtonRoot>
              <ButtonRoot
                class="row-button strong"
                aria-label={tr("app.load.svc.chooseLabel", { service: service.name })}
                onclick={() => inputs[service.id]?.click()}
              >
                {tr("app.load.svc.choose")}
              </ButtonRoot>
            </span>
            <input
              bind:this={inputs[service.id]}
              class="visually-hidden"
              type="file"
              tabindex="-1"
              accept={service.accept}
              aria-label={tr("app.load.svc.input", { service: service.name })}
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
    <p class="empty">
      {tr("app.load.svc.none")}
      <ButtonRoot class="link" onclick={clearSearch}>{tr("app.load.svc.showAll")}</ButtonRoot>
    </p>
  {/if}
</div>

<style>
  .service-files {
    display: grid;
    gap: 0.7rem;
    margin-block-start: 0.75rem;
  }
  p {
    margin: 0;
  }
  .intro,
  .count {
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }
  .service-search {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem 0.75rem;
    align-items: center;
  }
  .search-field {
    flex: 1 1 14rem;
  }
  .search-field input {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    inline-size: 100%;
    min-block-size: 40px;
    padding: 0.48rem 0.75rem;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .search-field input:hover {
    border-color: var(--line-strong);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  :global(.chip) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 620;
    min-block-size: 34px;
    padding: 0.25rem 0.8rem;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  :global(.chip:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    color: var(--ink);
  }
  :global(.chip[aria-pressed="true"]) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line));
    color: var(--accent-text);
  }
  .service-files :global(.service-list) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    display: grid;
    gap: 0;
    grid-template-columns: 1fr;
    list-style: none;
    margin: 0;
    overflow: clip;
    padding: 0;
  }
  .service-files :global(.service-list > li) {
    border-block-end: 1px solid var(--line);
    display: block;
    min-block-size: 0;
    padding: 0.4rem 0.75rem;
    transition: background-color 120ms var(--ease-out);
  }
  .service-files :global(.service-list > li:last-child) {
    border-block-end: 0;
  }
  .service-files :global(.service-list > li:hover) {
    background: color-mix(in oklab, var(--secondary) 38%, transparent);
  }
  .service-row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.75rem;
    min-block-size: 44px;
  }
  .service-name {
    display: flex;
    flex: 1 1 12rem;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.15rem 0.6rem;
    min-inline-size: 0;
  }
  .service-name strong {
    font-size: 0.85rem;
    font-weight: 660;
  }
  .formats {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 0.08rem 0.45rem;
  }
  .loaded-tag {
    background: color-mix(in oklab, var(--success) 10%, var(--paper));
    border: 1px solid color-mix(in oklab, var(--success) 30%, transparent);
    border-radius: 999px;
    color: var(--success);
    font-size: 0.7rem;
    font-weight: 660;
    padding: 0.14rem 0.55rem;
  }
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  :global(.row-button) {
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 640;
    min-block-size: 34px;
    padding: 0.25rem 0.68rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  :global(.row-button:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
  }
  :global(.row-button.strong) {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper);
  }
  :global(.row-button.strong:hover) {
    opacity: 0.9;
    background: var(--ink);
    border-color: var(--ink);
  }
  :global(.row-button[aria-expanded="true"]) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line));
    color: var(--accent-text);
  }
  .how p {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    max-inline-size: 68ch;
    padding: 0.2rem 0 0.55rem;
  }
  .empty {
    color: var(--muted);
    font-size: 0.84rem;
  }
  :global(.link) {
    background: none;
    border: 0;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    padding: 0.3rem;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  :global(.link:hover) {
    text-decoration-thickness: 2px;
  }
  :global(.chip:focus-visible),
  :global(.row-button:focus-visible),
  :global(.link:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .search-field input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .visually-hidden {
    clip-path: inset(50%);
    block-size: 1px;
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
</style>
