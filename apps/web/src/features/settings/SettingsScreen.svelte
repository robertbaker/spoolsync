<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { onMount, tick } from "svelte";

  import { AlertDialog } from "../../components/starwind-primitives/alert-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trNumber } from "../../i18n";
  import { clearApplySelections } from "../apply/apply-selection";
  import AiSettings from "../assistant/AiSettings.svelte";
  import { clearHealthDrafts } from "../health/drafts";
  import { readLoadResult } from "../sources/inventory-storage";
  import { announceChange } from "../sources/load-state";
  import { clearSyncHistoryDraft } from "../sync-history/history-draft";
  import type { HistoryRollback } from "../sync-history/history-rollback";
  import {
    describeHistoryEntry,
    filterSyncHistory,
    formatHistoryTime,
    readSyncHistory,
    type SyncHistoryFilter,
  } from "../sync-history/history-storage";
  import HistoryRollbackPreview from "../sync-history/HistoryRollbackPreview.svelte";
  import {
    readRollbackReport,
    savedRollbackReportIds,
    type RollbackReport,
  } from "../sync-history/rollback-report-storage";
  import RollbackFileReview from "../sync-history/RollbackFileReview.svelte";
  import SyncHistoryTools from "../sync-history/SyncHistoryTools.svelte";
  import { readHistoryRollback, savedRollbackIds } from "../sync-history/write-history";
  import AboutPanel from "./AboutPanel.svelte";
  import BackupPanel from "./BackupPanel.svelte";
  import ChangelogPanel from "./ChangelogPanel.svelte";
  import SavedDataPanel from "./SavedDataPanel.svelte";
  import { applySettingsSearch, type SettingsSearchResult } from "./settings-search";
  import SettingsNav from "./SettingsNav.svelte";
  import SettingsPreferences from "./SettingsPreferences.svelte";
  import SettingsTransfer from "./SettingsTransfer.svelte";
  import { applySavedAppearance } from "./theme-settings";
  import ThemeSettings from "./ThemeSettings.svelte";

  let {
    session,
    onInventoryRefresh,
  }: {
    session: SyncSession | null;
    onInventoryRefresh: (session: SyncSession) => void;
  } = $props();

  let origin = $state("");
  let inventories = $state<LoadResult[]>([]);
  let storageAvailable = $state(true);
  let confirmingClear = $state(false);
  let status = $state("");
  let history = $state.raw(readSyncHistory().toReversed());
  let historyFilter = $state<Required<SyncHistoryFilter>>({
    source: "all",
    via: "all",
    outcome: "all",
    query: "",
  });
  const shownHistory = $derived(filterSyncHistory(history, historyFilter));
  let rollbacks = $state.raw(savedRollbackIds());
  let reports = $state.raw(savedRollbackReportIds());
  let selected = $state.raw<HistoryRollback | null>(null);
  let selectedReport = $state.raw<RollbackReport>();
  let rollbackMessage = $state("");
  let rollbackTrigger: HTMLButtonElement | undefined;
  /** Bumped when saved settings change underneath the panels, so they read storage again. */
  let storageRevision = $state(0);

  let searchQuery = $state("");
  let navHeight = $state(0);
  let screen: HTMLElement | undefined;
  let search = $state.raw<SettingsSearchResult>({ matches: null, count: 0 });

  // Sections are hidden in the DOM, so look again when the query or the saved settings change.
  $effect(() => {
    const query = searchQuery;
    void storageRevision;
    void tr("app.set.nav");
    void tick().then(() => {
      if (screen) search = applySettingsSearch(screen, query);
    });
  });

  function afterStoredSettingsChanged(): void {
    applySavedAppearance();
    storageRevision++;
    refresh();
    history = readSyncHistory().toReversed();
    rollbacks = savedRollbackIds();
    reports = savedRollbackReportIds();
  }

  const spoolCount = $derived(
    inventories.reduce((total, inventory) => total + inventory.spools.length, 0),
  );

  function refresh(): void {
    try {
      // Touch the storage getter first; it can throw when the browser has disabled this origin.
      void window.sessionStorage.length;
      inventories = SOURCE_IDS.flatMap((source) => {
        const inventory = readLoadResult(source);
        return inventory ? [inventory] : [];
      });
      storageAvailable = true;
    } catch {
      inventories = [];
      storageAvailable = false;
    }
  }

  // The address sits in <code>, so the sentence is split around it.
  const originParts = $derived(tr("app.set.storage.origin", { origin: "\u0000" }).split("\u0000"));

  function openRollback(id: string, trigger: HTMLButtonElement, showResults = false): void {
    const result = showResults ? readRollbackReport(id) : null;
    const saved = showResults ? result?.rollback : readHistoryRollback(id);
    rollbackMessage = saved
      ? ""
      : showResults
        ? tr("app.set.hist.noResults")
        : tr("app.set.hist.noRollback");
    if (!saved) return;
    rollbackTrigger = trigger;
    selectedReport = result?.report;
    selected = saved;
  }

  function refreshReports(): void {
    reports = savedRollbackReportIds();
  }

  async function closeRollback(): Promise<void> {
    selected = null;
    selectedReport = undefined;
    await tick();
    rollbackTrigger?.focus();
  }

  function afterRestore(appliedSession: SyncSession): void {
    onInventoryRefresh(appliedSession);
    refresh();
    history = readSyncHistory().toReversed();
    rollbacks = savedRollbackIds();
  }

  function afterHistoryCleared(): void {
    history = [];
    rollbacks = savedRollbackIds();
    reports = savedRollbackReportIds();
  }

  function clearLoadedInventories(): void {
    try {
      const storage = window.sessionStorage;
      for (const source of SOURCE_IDS) storage.removeItem(`spoolsync:load:${source}`);
      clearHealthDrafts();
      clearApplySelections();
      clearSyncHistoryDraft();
      announceChange();
      confirmingClear = false;
      refresh();
      status = tr("app.set.inv.cleared");
    } catch {
      confirmingClear = false;
      status = tr("app.set.inv.clearFailed");
      refresh();
    }
  }

  onMount(() => {
    origin = window.location.origin;
    refresh();
  });
</script>

<section
  class="settings-screen"
  aria-labelledby="settings-title"
  bind:this={screen}
  style:--settings-nav-height={`${navHeight}px`}
>
  <header class="settings-header">
    <div>
      <h1 class="page-heading" id="settings-title">{tr("app.nav.settings")}</h1>
      <p class="page-description">{tr("app.set.intro")}</p>
    </div>
  </header>

  <SettingsNav
    bind:query={searchQuery}
    bind:height={navHeight}
    matches={search.matches}
    count={search.count}
  />
  {#if search.matches && search.count === 0}
    <p class="status-message" role="status">
      {tr("app.set.search.none", { query: searchQuery.trim() })}
    </p>
  {/if}

  <div class="settings-group" role="group" aria-labelledby="settings-group-personalize">
    <p class="group-label" id="settings-group-personalize">{tr("app.set.group.personalize")}</p>
    {#key storageRevision}
      <ThemeSettings />
      <SettingsPreferences />
      <AiSettings {storageRevision} />
    {/key}
  </div>

  <div class="settings-group" role="group" aria-labelledby="settings-group-data">
    <p class="group-label" id="settings-group-data">{tr("app.set.group.data")}</p>
    <section class="settings-section" aria-labelledby="storage-title">
      <div class="section-intro">
        <h2 id="storage-title">{tr("app.set.storage.title")}</h2>
        <p>{tr("app.set.storage.hint")}</p>
      </div>

      <dl class="storage-list">
        <div>
          <dt>{tr("app.set.storage.tab")}</dt>
          <dd>{tr("app.set.storage.tabHint")}</dd>
        </div>
        <div>
          <dt>{tr("app.set.storage.browser")}</dt>
          <dd>{tr("app.set.storage.browserHint")}</dd>
        </div>
      </dl>

      <p class="origin-note">
        {originParts[0]}<code>{origin || tr("app.set.storage.localAddress")}</code>{originParts[1]}
      </p>
    </section>

    <SavedDataPanel revision={storageRevision} onForgotten={afterStoredSettingsChanged} />
    <section class="settings-section inventory-settings" aria-labelledby="inventory-title">
      <div class="section-intro">
        <h2 id="inventory-title">{tr("app.set.inv.title")}</h2>
        <p>{tr("app.set.inv.hint")}</p>
      </div>

      {#if storageAvailable}
        <p class="inventory-summary" aria-live="polite">
          <strong>{trNumber(inventories.length)}</strong>
          {tr("app.set.inv.services", { count: inventories.length })}
          <span aria-hidden="true">·</span>
          <strong>{trNumber(spoolCount)}</strong> {tr("app.ins.spoolsNoun", { count: spoolCount })}
        </p>
        {#if inventories.length}
          <ul class="inventory-list" aria-label={tr("app.set.inv.list")}>
            {#each inventories as inventory (inventory.source)}
              <li>
                <span>{SOURCE_LABELS[inventory.source]}</span><span>
                  {trNumber(inventory.spools.length)}
                  {tr("app.ins.spoolsNoun", { count: inventory.spools.length })}
                </span>
              </li>
            {/each}
          </ul>
        {/if}
        <AlertDialog.Root bind:open={confirmingClear}>
          <AlertDialog.Trigger
            class="clear-button quiet-clear inventory-clear"
            disabled={inventories.length === 0 || selected !== null}
            onclick={() => {
              status = "";
            }}
          >
            {tr("app.set.inv.clear")}
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop />
            <AlertDialog.Viewport>
              <AlertDialog.Popup>
                <AlertDialog.Title>
                  {tr("app.set.inv.confirmTitle", { count: inventories.length })}
                </AlertDialog.Title>
                <AlertDialog.Description>
                  {tr("app.set.inv.confirmText")}
                </AlertDialog.Description>
                <div class="alert-dialog-actions">
                  <AlertDialog.Close class="secondary-button">
                    {tr("app.set.inv.keep")}
                  </AlertDialog.Close>
                  <AlertDialog.Close
                    class="clear-button confirm-clear"
                    onclick={clearLoadedInventories}
                  >
                    {tr("app.set.inv.confirm")}
                  </AlertDialog.Close>
                </div>
              </AlertDialog.Popup>
            </AlertDialog.Viewport>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      {:else}
        <p class="storage-warning" role="status">{tr("app.set.inv.noStorage")}</p>
      {/if}

      <p class="status-message" role="status" aria-live="polite">{status}</p>
    </section>
    <SettingsTransfer onImported={afterStoredSettingsChanged} />
    <BackupPanel onRestored={afterStoredSettingsChanged} />
  </div>

  <div class="settings-group" role="group" aria-labelledby="settings-group-activity">
    <p class="group-label" id="settings-group-activity">{tr("app.set.group.activity")}</p>
    <section class="settings-section" aria-labelledby="activity-title">
      <div class="section-intro">
        <h2 id="activity-title">{tr("app.set.hist.title")}</h2>
        <p>{tr("app.set.hist.hint")}</p>
      </div>
      <RollbackFileReview {session} onApplied={afterRestore} />
      <p role="status">{rollbackMessage}</p>
      {#if selected && session}
        <HistoryRollbackPreview
          rollback={selected}
          {session}
          initialReport={selectedReport}
          onApplied={() => session && afterRestore(session)}
          onReportSaved={refreshReports}
          onClose={closeRollback}
        />
      {/if}
      <SyncHistoryTools
        bind:filter={historyFilter}
        shown={shownHistory}
        total={history.length}
        disabled={selected !== null}
        onCleared={afterHistoryCleared}
      />
      {#if history.length}
        {#if !shownHistory.length}<p class="status-message">{tr("app.set.hist.noMatch")}</p>{/if}
        <ol class="activity-list">
          {#each shownHistory as entry}
            <li>
              <time datetime={entry.at}>{formatHistoryTime(entry.at)}</time>{describeHistoryEntry(
                entry,
              )}
              {#if session && entry.rollbackId}
                {@const id = entry.rollbackId}
                {#if rollbacks.has(id) || reports.has(id)}
                  <div class="activity-action button-row">
                    {#if rollbacks.has(id)}
                      <ButtonRoot
                        class="button secondary"
                        disabled={selected !== null}
                        onclick={(event) => openRollback(id, event.currentTarget)}
                      >
                        {tr("app.set.hist.preview")}
                      </ButtonRoot>
                    {/if}
                    {#if reports.has(id)}
                      <ButtonRoot
                        class="button secondary"
                        disabled={selected !== null}
                        onclick={(event) => openRollback(id, event.currentTarget, true)}
                      >
                        {tr("app.set.hist.results")}
                      </ButtonRoot>
                    {/if}
                  </div>
                {/if}
              {/if}
            </li>
          {/each}
        </ol>
      {:else}
        <p class="status-message">{tr("app.set.hist.none")}</p>
      {/if}
    </section>

    <ChangelogPanel />
  </div>

  <div class="settings-group" role="group" aria-labelledby="settings-group-about">
    <p class="group-label" id="settings-group-about">{tr("app.set.group.about")}</p>
    <AboutPanel />
  </div>
</section>

<style>
  .settings-screen {
    color: var(--ink);
    max-width: 920px;
  }
  .settings-header {
    margin-block-end: 1.25rem;
  }
  .settings-group {
    display: grid;
    gap: 0.9rem;
    margin-block-end: 2rem;
  }
  .group-label {
    align-items: center;
    color: var(--muted);
    display: flex;
    font-size: 0.72rem;
    font-weight: 700;
    gap: 0.65rem;
    letter-spacing: 0.08em;
    margin: 0.5rem 0 0.1rem;
    text-transform: uppercase;
  }
  .group-label::after {
    background: var(--line);
    content: "";
    flex: 1;
    block-size: 1px;
  }
  :global(.settings-section) {
    scroll-margin-block-start: calc(var(--settings-nav-height, 0px) + 1rem);
  }
  :global(.settings-section[hidden]) {
    display: none;
  }
  h2,
  p {
    margin: 0;
  }
  .settings-header .page-description {
    margin-block-start: 8px;
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.55;
    margin-block-start: 0.35rem;
    text-wrap: pretty;
  }
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 680;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  .storage-list {
    display: grid;
    gap: 0;
    margin: 1rem 0 0;
    border-block-start: 1px solid var(--line);
  }
  .storage-list > div {
    display: grid;
    gap: 0.3rem 1.25rem;
    grid-template-columns: minmax(160px, 0.5fr) minmax(0, 1.5fr);
    padding-block: 0.85rem;
    border-block-end: 1px solid var(--line);
  }
  .storage-list > div:last-child {
    border-block-end: 0;
    padding-block-end: 0;
  }
  dt {
    font-size: 0.84rem;
    font-weight: 650;
  }
  dd {
    color: var(--muted);
    font-size: 0.84rem;
    line-height: 1.55;
    margin: 0;
  }
  .origin-note {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 1.15rem;
    padding: 0.75rem 0.9rem;
  }
  code {
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    font-size: 0.75rem;
    overflow-wrap: anywhere;
    padding: 0.1rem 0.35rem;
  }
  .inventory-settings {
    margin-block-start: 0;
  }
  .inventory-summary {
    align-items: center;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    color: var(--muted);
    display: inline-flex;
    flex-wrap: wrap;
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
    gap: 0.35rem 0.45rem;
    margin-block: 1rem;
    padding: 0.5rem 0.85rem;
  }
  .inventory-summary strong {
    color: var(--ink);
    font-weight: 700;
  }
  :global(.clear-button),
  :global(.secondary-button) {
    align-items: center;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    corner-shape: squircle;
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 650;
    justify-content: center;
    min-height: 40px;
    padding: 0.55rem 0.95rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  :global(.clear-button) {
    background: var(--danger);
    color: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  :global(.clear-button:hover:not(:disabled)) {
    opacity: 0.92;
  }
  /* Quiet variant for the buttons that open a confirmation; the confirm button inside the dialog stays solid. */
  :global(.clear-button.quiet-clear) {
    background: var(--paper);
    border-color: color-mix(in oklab, var(--danger) 40%, var(--line));
    box-shadow: var(--shadow-xs);
    color: var(--danger);
  }
  :global(.clear-button.quiet-clear:hover:not(:disabled)) {
    background: color-mix(in oklab, var(--danger) 10%, var(--paper));
    border-color: var(--danger);
    opacity: 1;
  }
  :global(.clear-button.quiet-clear:disabled) {
    background: var(--surface-subtle);
    border-color: var(--line);
    box-shadow: none;
    color: var(--muted);
  }
  :global(.clear-button:disabled) {
    background: var(--surface-subtle);
    border-color: var(--line);
    box-shadow: none;
    color: var(--muted);
    cursor: not-allowed;
  }
  :global(.secondary-button) {
    background: var(--paper);
    border-color: var(--line-strong);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
  }
  :global(.secondary-button:hover:not(:disabled)) {
    background: var(--surface-subtle);
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  :global(.clear-button:focus-visible),
  :global(.secondary-button:focus-visible) {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
    outline: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.clear-button:not(:disabled):active),
    :global(.secondary-button:not(:disabled):active) {
      scale: 0.98;
    }
  }
  .status-message {
    color: var(--muted);
    font-size: 0.82rem;
    margin-block-start: 0.75rem;
    min-height: 1.3em;
  }
  .storage-warning {
    background: color-mix(in oklab, var(--danger) 8%, var(--paper));
    border: 1px solid color-mix(in oklab, var(--danger) 30%, transparent);
    border-radius: var(--radius-md);
    color: var(--danger);
    font-size: 0.84rem;
    margin-block-start: 1rem;
    padding: 0.7rem 0.9rem;
  }
  .inventory-list {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    list-style: none;
    margin: 0 0 1rem;
    overflow: clip;
    padding: 0;
  }
  :global(.inventory-clear) {
    margin-block-start: 0;
  }
  .inventory-list li {
    align-items: center;
    background: var(--surface-subtle);
    border-block-end: 1px solid var(--line);
    display: flex;
    font-size: 0.84rem;
    font-weight: 560;
    justify-content: space-between;
    min-height: 44px;
    padding-inline: 0.9rem;
  }
  .inventory-list li:last-child {
    border-block-end: 0;
  }
  .inventory-list li span:last-child {
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }
  .activity-list {
    display: grid;
    gap: 0.5rem;
    list-style: none;
    margin-block-start: 1rem;
    padding: 0;
  }
  .activity-list li {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 0.84rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
    padding: 0.75rem 0.9rem;
    transition: border-color 140ms var(--ease-out);
  }
  .activity-list li:hover {
    border-color: var(--line-strong);
  }
  .activity-list time {
    color: var(--muted);
    display: block;
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    margin-block-end: 0.2rem;
  }
  .activity-action {
    margin-block-start: 0.6rem;
  }
  @media (max-width: 600px) {
    .storage-list > div {
      grid-template-columns: 1fr;
      gap: 0.15rem;
    }
  }
</style>
