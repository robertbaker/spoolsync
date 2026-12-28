<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
  import { pushRecent, resultsFor } from "@spoolsync/web-shared/features/command-palette/rank";
  import {
    readDisplaySettings,
    updateDisplaySettings,
  } from "@spoolsync/web-shared/features/units/units";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { assistantChat } from "../assistant/assistant-chat.svelte";
  import { combinedCsvFile, downloadTextFile } from "../inventory/inventory-export";
  import { revealSection } from "../shell/reveal";
  import {
    openExternal,
    openSetup,
    openShortcuts,
    pwaActions,
    shell,
    startTour,
  } from "../shell/shell-state.svelte";
  import ShellDialog from "../shell/ShellDialog.svelte";
  import {
    paletteCommands,
    paletteSpools,
    type PaletteDestination,
    type PaletteItem,
  } from "./commands";

  let {
    destinations,
    current,
    inventories,
    onRedraw,
  }: {
    destinations: readonly PaletteDestination[];
    current: string;
    inventories: readonly LoadResult[];
    /** Screens read display settings when they open, so a change needs them redrawn. */
    onRedraw: () => void;
  } = $props();

  const RECENT_KEY = "spoolsync:app-palette-recent";
  const MAX_RECENTS = 8;
  const groupLabel = (group: PaletteItem["group"]): string =>
    group === "Pages" ? tr("app.palette.group.Pages") : tr(`palette.group.${group}`);

  let query = $state("");
  let active = $state(0);
  let recents = $state.raw<string[]>([]);
  let commands = $state.raw<PaletteItem[]>([]);
  let spools = $state.raw<PaletteItem[]>([]);
  let input = $state<HTMLInputElement>();
  let listbox = $state<HTMLUListElement>();
  let pending: PaletteItem | null = null;

  const browsing = $derived(query.trim() === "");
  const shown = $derived.by(() => {
    // With nothing typed, recently chosen spools sit beside the commands; otherwise spools are only
    // found by searching.
    const recentSpools = browsing ? spools.filter((spool) => recents.includes(spool.id)) : [];
    return resultsFor(query, [...commands, ...recentSpools], spools, recents);
  });
  const rows = $derived.by(() => {
    const recentIds = new Set(recents);
    let group = "";
    return shown.map((item, index) => {
      const heading =
        browsing && recentIds.has(item.id) ? tr("palette.recent") : groupLabel(item.group);
      const showHeading = heading !== group;
      group = heading;
      return { item, index, heading: showHeading ? heading : null };
    });
  });

  function readRecents(): string[] {
    try {
      const parsed: unknown = JSON.parse(read(local, RECENT_KEY) ?? "[]");
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  }

  function navigate(hash: string): void {
    location.hash = hash.replace(/^#/, "");
  }

  function prepare(): void {
    commands = paletteCommands({
      destinations,
      current,
      loadedCount: inventories.length,
      installAvailable: shell.installAvailable,
      updateWaiting: shell.updateWaiting,
      navigate,
      reveal: revealSection,
      weightUnit: readDisplaySettings().weightUnit,
      toggleUnits: () => {
        updateDisplaySettings({
          weightUnit: readDisplaySettings().weightUnit === "g" ? "oz" : "g",
        });
        onRedraw();
      },
      downloadCombined: () => downloadTextFile(combinedCsvFile(inventories, new Date())),
      showShortcuts: openShortcuts,
      startTour,
      openSetup,
      openAssistant: () => {
        assistantChat.open = true;
      },
      install: () => pwaActions.install(),
      update: () => pwaActions.update(),
      openLink: openExternal,
    });
    spools = paletteSpools(inventories, navigate);
    recents = readRecents();
    query = shell.paletteQuery;
    active = 0;
    input?.focus();
    input?.select();
  }

  function setActive(index: number): void {
    if (!shown.length) {
      active = 0;
      return;
    }
    active = (index + shown.length) % shown.length;
    listbox?.querySelector(`#palette-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }

  function choose(item: PaletteItem): void {
    const next = pushRecent(readRecents(), item.id, MAX_RECENTS);
    write(local, RECENT_KEY, JSON.stringify(next));
    // Runs once the dialog closed and focus went back, so an action may open another dialog.
    pending = item;
    shell.paletteOpen = false;
  }

  function closed(): void {
    const item = pending;
    pending = null;
    query = "";
    if (item) setTimeout(item.run, 0);
  }

  function keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(active + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active - 1);
    } else if (event.key === "Home" && event.ctrlKey) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && event.ctrlKey) {
      event.preventDefault();
      setActive(shown.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = shown[active];
      if (item) choose(item);
    }
  }
</script>

<ShellDialog
  bind:open={shell.paletteOpen}
  label={tr("palette.label")}
  width="36rem"
  placement="top"
  onopen={prepare}
  onclose={closed}
>
  <div class="palette">
    <div class="palette-search">
      <input
        bind:this={input}
        bind:value={query}
        oninput={() => (active = 0)}
        onkeydown={keydown}
        type="text"
        role="combobox"
        placeholder={tr("app.palette.placeholder")}
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="go"
        aria-label={tr("palette.label")}
        aria-expanded={shown.length > 0}
        aria-controls="palette-list"
        aria-autocomplete="list"
        aria-activedescendant={shown.length ? `palette-option-${active}` : undefined}
      />
      <ButtonRoot
        class="palette-close"
        aria-label={tr("app.common.close")}
        title={tr("app.common.close")}
        onclick={() => (shell.paletteOpen = false)}
      >
        ×
      </ButtonRoot>
    </div>
    <ul id="palette-list" role="listbox" aria-label={tr("palette.results")} bind:this={listbox}>
      {#each rows as row (row.item.id)}
        {#if row.heading}
          <li role="presentation" class="palette-group">{row.heading}</li>
        {/if}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id={`palette-option-${row.index}`}
          role="option"
          aria-selected={row.index === active}
          onclick={() => choose(row.item)}
          onmousemove={() => {
            if (active !== row.index) active = row.index;
          }}
        >
          <span class="palette-title">{row.item.title}</span>
          {#if row.item.subtitle}<span class="palette-subtitle">{row.item.subtitle}</span>{/if}
        </li>
      {:else}
        <li role="presentation" class="palette-empty">{tr("app.palette.nothing")}</li>
      {/each}
    </ul>
    <p class="visually-hidden" role="status">
      {shown.length ? tr("palette.resultCount", { count: shown.length }) : tr("palette.noResults")}
    </p>
    <p class="palette-hints" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd> {tr("app.palette.move")}</span>
      <span><kbd>Enter</kbd> {tr("app.palette.choose")}</span>
      <span><kbd>Esc</kbd> {tr("app.palette.dismiss")}</span>
    </p>
  </div>
</ShellDialog>

<style>
  .palette {
    margin: -0.5rem;
  }

  .palette-search {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .palette-search input {
    flex: 1;
    min-inline-size: 0;
    min-block-size: 46px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 0 0.95rem;
    color: var(--ink);
    font: inherit;
    font-size: 16px;
    text-overflow: ellipsis;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  .palette-search input:focus-visible {
    outline: none;
    border-color: var(--primary);
    background: var(--paper);
    box-shadow: 0 0 0 3px var(--ring);
  }

  :global(.palette-close) {
    display: inline-grid;
    place-items: center;
    flex: none;
    inline-size: 44px;
    block-size: 44px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    color: var(--muted);
    cursor: pointer;
    font-size: 1.25rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }

  :global(.palette-close:hover) {
    background: var(--secondary);
    color: var(--ink);
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.palette-close:active) {
      scale: 0.96;
    }
  }

  ul {
    max-block-size: min(60dvh, 26rem);
    margin: 0.5rem 0 0;
    padding: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
    list-style: none;
  }

  .palette-group {
    padding: 0.75rem 0.75rem 0.25rem;
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  [role="option"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-block-size: 44px;
    border-radius: 10px;
    padding: 0.5rem 0.75rem;
    cursor: pointer;
    font-size: 14px;
    transition:
      background-color 100ms ease,
      box-shadow 100ms ease;
  }

  [role="option"][aria-selected="true"] {
    background: var(--accent-soft);
    color: var(--ink);
  }

  [role="option"][aria-selected="true"] {
    box-shadow: inset 3px 0 0 var(--primary);
  }

  .palette-title {
    min-inline-size: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .palette-subtitle {
    flex: none;
    max-inline-size: 45%;
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .palette-empty {
    padding: 1.5rem 0.75rem;
    color: var(--muted);
    font-size: 14px;
    text-align: center;
  }

  .palette-hints {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin: 0.5rem 0 0;
    padding-inline: 0.25rem;
    color: var(--muted);
    font-size: 12px;
  }

  /* Keyboard hints mean nothing on touch-only devices. */
  @media (hover: none) and (pointer: coarse) {
    .palette-hints {
      display: none;
    }
  }

  kbd {
    display: inline-block;
    min-inline-size: 1.35rem;
    margin-inline-end: 0.2rem;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: var(--surface-subtle);
    box-shadow: 0 1px 0 var(--line);
    padding: 1px 0.3rem;
    font-family: ui-monospace, monospace;
    font-size: 11px;
    font-weight: 600;
    text-align: center;
  }

  @media (forced-colors: active) {
    [role="option"][aria-selected="true"] {
      outline: 2px solid Highlight;
    }
  }
</style>
