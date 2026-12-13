<script lang="ts">
  import { tr } from "../lib/i18n";
  import { onMount, tick } from "svelte";

  import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
  import { readLoadResult } from "~/lib/browser/storage";
  import { announceChange } from "~/scripts/load/state";
  import type { SyncSession } from "~/scripts/sync/session";
  import { describeHistoryEntry, formatHistoryTime, readSyncHistory } from "~/lib/browser/storage/sync-history";
  import { clearHealthDrafts } from "../lib/health-drafts";
  import { clearApplySelections } from "../lib/apply-selection";
  import { clearSyncHistoryDraft } from "../lib/sync-history-draft";
  import { readHistoryRollback, savedRollbackIds } from "../lib/write-history";
  import type { HistoryRollback } from "../lib/history-rollback";
  import { readRollbackReport, savedRollbackReportIds, type RollbackReport } from "../lib/rollback-report-storage";
  import HistoryRollbackPreview from "./HistoryRollbackPreview.svelte";
  import RollbackFileReview from "./RollbackFileReview.svelte";
  import SettingsTransfer from "./SettingsTransfer.svelte";
  import BackupPanel from "./BackupPanel.svelte";
  import ChangelogPanel from "./ChangelogPanel.svelte";
  import SavedDataPanel from "./SavedDataPanel.svelte";
  import SettingsPreferences from "./SettingsPreferences.svelte";
  import ThemeSettings from "./ThemeSettings.svelte";
  import { applySavedAppearance } from "../lib/theme-settings";
  import { AlertDialog } from "./starwind-primitives/alert-dialog";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { session, onInventoryRefresh }: {
    session: SyncSession | null;
    onInventoryRefresh: (session: SyncSession) => void;
  } = $props();

  let origin = $state("");
  let inventories = $state<LoadResult[]>([]);
  let storageAvailable = $state(true);
  let confirmingClear = $state(false);
  let status = $state("");
  let history = $state.raw(readSyncHistory().toReversed());
  let rollbacks = $state.raw(savedRollbackIds());
  let reports = $state.raw(savedRollbackReportIds());
  let selected = $state.raw<HistoryRollback | null>(null);
  let selectedReport = $state.raw<RollbackReport>();
  let rollbackMessage = $state("");
  let rollbackTrigger: HTMLButtonElement | undefined;
  /** Bumped when saved settings change underneath the panels, so they read storage again. */
  let storageRevision = $state(0);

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

  function openRollback(id: string, trigger: HTMLButtonElement, showResults = false): void {
    const result = showResults ? readRollbackReport(id) : null;
    const saved = showResults ? result?.rollback : readHistoryRollback(id);
    rollbackMessage = saved ? "" : showResults ? "The saved rollback results are unavailable." :
      "The saved rollback is unavailable. Use the rollback file if you downloaded one.";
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
      status = "Loaded inventories cleared from this tab.";
    } catch {
      confirmingClear = false;
      status = "The browser could not clear every inventory. Some may remain; try again.";
      refresh();
    }
  }

  onMount(() => {
    origin = window.location.origin;
    refresh();
  });
</script>

<section class="settings-screen" aria-labelledby="settings-title">
  <header class="settings-header">
    <div>
      <h1 class="page-heading" id="settings-title">{tr("app.nav.settings")}</h1>
      <p class="page-description">Appearance, preferences, saved browser data, backups, and sync history.</p>
    </div>
  </header>

  {#key storageRevision}
    <ThemeSettings />
    <SettingsPreferences />
  {/key}

  <section class="settings-section" aria-labelledby="storage-title">
    <div class="section-intro">
      <h2 id="storage-title">Where your data stays</h2>
      <p>This app works in your browser. Your inventory data is not sent to SpoolSync.</p>
    </div>

    <dl class="storage-list">
      <div>
        <dt>This tab · session storage</dt>
        <dd>Loaded inventories, health drafts, and preview choices survive a refresh in this tab.</dd>
      </div>
      <div>
        <dt>This browser · local storage</dt>
        <dd>Preferences and match answers can stay in this browser between visits. Connection details use local or session storage according to their “remember” choice.</dd>
      </div>
    </dl>

    <p class="origin-note">
      This app’s browser data belongs to <code>{origin || "this app’s local address"}</code>. It is separate from the hosted site and from other local app addresses.
    </p>
  </section>

  <SavedDataPanel revision={storageRevision} onForgotten={afterStoredSettingsChanged} />
  <SettingsTransfer onImported={afterStoredSettingsChanged} />
  <BackupPanel onRestored={afterStoredSettingsChanged} />

  <section class="settings-section inventory-settings" aria-labelledby="inventory-title">
    <div class="section-intro">
      <h2 id="inventory-title">Loaded inventories</h2>
      <p>Clear the inventory snapshots used by Inventory, Sync, and Health. Saved preferences and connection settings will stay as they are.</p>
    </div>

    {#if storageAvailable}
      <p class="inventory-summary" aria-live="polite">
        <strong>{inventories.length}</strong> {inventories.length === 1 ? "service" : "services"}
        <span aria-hidden="true">·</span>
        <strong>{spoolCount}</strong> {spoolCount === 1 ? "spool" : "spools"}
      </p>
      <AlertDialog.Root bind:open={confirmingClear}>
        <AlertDialog.Trigger
          class="clear-button"
          disabled={inventories.length === 0 || selected !== null}
          onclick={() => { status = ""; }}
        >
          Clear loaded inventories
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>Clear {inventories.length} {inventories.length === 1 ? "inventory" : "inventories"}?</AlertDialog.Title>
              <AlertDialog.Description>
                This clears the inventory snapshots and their health drafts from this tab. You can load the exports again later.
              </AlertDialog.Description>
              <div class="alert-dialog-actions">
                <AlertDialog.Close class="secondary-button">Keep inventories</AlertDialog.Close>
                <AlertDialog.Close class="clear-button confirm-clear" onclick={clearLoadedInventories}>Clear inventories</AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    {:else}
      <p class="storage-warning" role="status">Browser session storage is unavailable, so this app cannot read or clear loaded inventories.</p>
    {/if}

    <p class="status-message" role="status" aria-live="polite">{status}</p>
    {#if inventories.length}
      <ul class="inventory-list" aria-label="Loaded inventories to be cleared">
        {#each inventories as inventory (inventory.source)}
          <li><span>{SOURCE_LABELS[inventory.source]}</span><span>{inventory.spools.length} {inventory.spools.length === 1 ? "spool" : "spools"}</span></li>
        {/each}
      </ul>
    {/if}
  </section>
  <section class="settings-section" aria-labelledby="activity-title">
    <div class="section-intro">
      <h2 id="activity-title">Sync history</h2>
      <p>Completed downloads and write attempts are saved in this browser. Recent Spoolman writes can retain their earlier field values for rollback.</p>
    </div>
    <RollbackFileReview {session} onApplied={afterRestore} />
    <p role="status">{rollbackMessage}</p>
    {#if selected && session}
      <HistoryRollbackPreview rollback={selected} {session} initialReport={selectedReport} onApplied={() => session && afterRestore(session)} onReportSaved={refreshReports} onClose={closeRollback} />
    {/if}
    {#if history.length}
      <ol class="activity-list">
        {#each history as entry}
          <li>
            <time datetime={entry.at}>{formatHistoryTime(entry.at)}</time>{describeHistoryEntry(entry)}
            {#if session && entry.rollbackId}
              {@const id = entry.rollbackId}
              {#if rollbacks.has(id) || reports.has(id)}
                <div class="activity-action button-row">
                  {#if rollbacks.has(id)}
                    <ButtonRoot class="button secondary" disabled={selected !== null} onclick={(event) => openRollback(id, event.currentTarget)}>Preview rollback</ButtonRoot>
                  {/if}
                  {#if reports.has(id)}
                    <ButtonRoot class="button secondary" disabled={selected !== null} onclick={(event) => openRollback(id, event.currentTarget, true)}>View rollback results</ButtonRoot>
                  {/if}
                </div>
              {/if}
            {/if}
          </li>
        {/each}
      </ol>
    {:else}
      <p class="status-message">No writes or downloads recorded.</p>
    {/if}
  </section>

  <ChangelogPanel />
</section>

<style>
  .settings-screen { color: var(--ink); max-width: 900px; }
  .settings-header { margin-block-end: 1.75rem; }
  h2, p { margin: 0; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .storage-list { display: grid; gap: .85rem; margin: 1.25rem 0 0; }
  .storage-list > div { display: grid; gap: .3rem; grid-template-columns: minmax(160px, .5fr) minmax(0, 1.5fr); }
  dt { font-size: .84rem; font-weight: 650; }
  dd { color: var(--muted); font-size: .84rem; line-height: 1.55; margin: 0; }
  .origin-note { background: var(--secondary); border-radius: 10px; color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: 1.25rem; padding: .75rem .9rem; }
  code { color: var(--ink); font-size: .76rem; overflow-wrap: anywhere; }
  .inventory-settings { margin-block-start: .4rem; }
  .inventory-summary { color: var(--muted); font-size: .85rem; margin-block: 1rem; }
  .inventory-summary strong { color: var(--ink); }
  :global(.clear-button), :global(.secondary-button) { align-items: center; border: 1px solid transparent; border-radius: 10px; corner-shape: squircle; cursor: pointer; display: inline-flex; font: inherit; font-size: .82rem; font-weight: 650; justify-content: center; min-height: 42px; padding: .6rem .95rem; }
  :global(.clear-button) { background: var(--danger); color: var(--paper); }
  :global(.clear-button:hover:not(:disabled)) { opacity: .9; }
  :global(.clear-button:disabled) { background: var(--secondary); border-color: var(--line); color: var(--muted); cursor: not-allowed; }
  :global(.secondary-button) { background: var(--paper); border-color: var(--line-strong); color: var(--ink); }
  :global(.secondary-button:hover) { background: var(--accent-soft); border-color: var(--primary); }
  :global(.clear-button:focus-visible), :global(.secondary-button:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  .status-message { color: var(--muted); font-size: .82rem; margin-block-start: .75rem; min-height: 1.3em; }
  .storage-warning { color: var(--danger); font-size: .84rem; margin-block-start: 1rem; }
  .inventory-list { border-block-start: 1px solid var(--line); list-style: none; margin: 1rem 0 0; padding: 0; }
  .inventory-list li { align-items: center; border-block-end: 1px solid var(--line); display: flex; font-size: .82rem; justify-content: space-between; min-height: 42px; padding-inline: .25rem; }
  .inventory-list li span:last-child { color: var(--muted); }
  .activity-list { list-style: none; padding: 0; margin-block-start: 12px; }
  .activity-list li { border-block-start: 1px solid var(--line); padding-block: 8px; font-size: .85rem; overflow-wrap: anywhere; }
  .activity-list time { display: block; color: var(--muted); font-size: .78rem; }
  .activity-action { margin-block-start: 6px; }
  @media (max-width: 600px) {
    .storage-list > div { grid-template-columns: 1fr; gap: .15rem; }
  }
</style>
