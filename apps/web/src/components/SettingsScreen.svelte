<script lang="ts">
  import { onMount, tick } from "svelte";

  import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
  import { readLoadResult } from "~/lib/browser/storage";
  import { announceChange } from "~/scripts/load/state";
  import type { SyncSession } from "~/scripts/sync/session";
  import { describeHistoryEntry, formatHistoryTime, readSyncHistory } from "~/lib/browser/storage/sync-history";
  import { clearHealthDrafts } from "../lib/health-drafts";
  import { legacySyncUrl } from "../lib/legacy-links";
  import { readHistoryRollback, savedRollbackIds } from "../lib/write-history";
  import type { HistoryRollback } from "../lib/history-rollback";
  import { readRollbackReport, savedRollbackReportIds, type RollbackReport } from "../lib/rollback-report-storage";
  import HistoryRollbackPreview from "./HistoryRollbackPreview.svelte";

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
  const rollbackUrl = legacySyncUrl("#rollback");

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
    if (!confirmingClear) return;

    try {
      const storage = window.sessionStorage;
      for (const source of SOURCE_IDS) storage.removeItem(`spoolsync:load:${source}`);
      clearHealthDrafts();
      announceChange();
      confirmingClear = false;
      refresh();
      status = "Loaded inventories cleared from this tab.";
    } catch {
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
  <header class="page-heading">
    <div>
      <h1 id="settings-title">Settings</h1>
      <p>See what this app keeps in your browser and clear its loaded inventories when you’re done.</p>
    </div>
  </header>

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

  <section class="settings-section inventory-settings" aria-labelledby="inventory-title">
    <div class="section-intro">
      <h2 id="inventory-title">Loaded inventories</h2>
      <p>Clear the inventory snapshots used by Load, Review, and Apply. Saved preferences and connection settings will stay as they are.</p>
    </div>

    {#if storageAvailable}
      <p class="inventory-summary" aria-live="polite">
        <strong>{inventories.length}</strong> {inventories.length === 1 ? "service" : "services"}
        <span aria-hidden="true">·</span>
        <strong>{spoolCount}</strong> {spoolCount === 1 ? "spool" : "spools"}
      </p>
      <button
        class="clear-button"
        type="button"
        disabled={inventories.length === 0 || selected !== null}
        onclick={() => { confirmingClear = true; status = ""; }}
      >
        Clear loaded inventories
      </button>
    {:else}
      <p class="storage-warning" role="status">Browser session storage is unavailable, so this app cannot read or clear loaded inventories.</p>
    {/if}

    {#if confirmingClear}
      <div class="confirm-panel" role="group" aria-labelledby="confirm-title">
        <div>
          <h3 id="confirm-title">Clear {inventories.length} {inventories.length === 1 ? "inventory" : "inventories"}?</h3>
          <p>This clears the inventory snapshots and their health drafts from this tab. You can load the exports again later.</p>
        </div>
        <div class="confirm-actions">
          <button class="secondary-button" type="button" onclick={() => { confirmingClear = false; }}>Keep inventories</button>
          <button class="clear-button confirm-clear" type="button" onclick={clearLoadedInventories}>Clear inventories</button>
        </div>
      </div>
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
      <p><a href={rollbackUrl}>Review a rollback file</a> to restore values from an earlier write.</p>
    </div>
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
                    <button class="button secondary" type="button" disabled={selected !== null} onclick={(event) => openRollback(id, event.currentTarget)}>Preview rollback</button>
                  {/if}
                  {#if reports.has(id)}
                    <button class="button secondary" type="button" disabled={selected !== null} onclick={(event) => openRollback(id, event.currentTarget, true)}>View rollback results</button>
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
</section>

<style>
  .settings-screen { color: var(--ink); margin-inline: auto; max-width: 900px; padding: clamp(1.25rem, 4vw, 3.5rem); }
  .page-heading { margin-block-end: 2rem; }
  h1, h2, h3, p { margin: 0; }
  h1 { font-size: clamp(1.8rem, 3.2vw, 2.65rem); font-weight: 680; letter-spacing: -.045em; line-height: 1.08; }
  .page-heading p, .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .storage-list { display: grid; gap: .85rem; margin: 1.25rem 0 0; }
  .storage-list > div { display: grid; gap: .3rem; grid-template-columns: minmax(160px, .5fr) minmax(0, 1.5fr); }
  dt { font-size: .84rem; font-weight: 650; }
  dd { color: var(--muted); font-size: .84rem; line-height: 1.55; margin: 0; }
  .origin-note { background: #f8f7f5; border-radius: 10px; color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: 1.25rem; padding: .75rem .9rem; }
  code { color: var(--ink); font-size: .76rem; overflow-wrap: anywhere; }
  .inventory-settings { margin-block-start: .4rem; }
  .inventory-summary { color: var(--muted); font-size: .85rem; margin-block: 1rem; }
  .inventory-summary strong { color: var(--ink); }
  .clear-button, .secondary-button { align-items: center; border: 1px solid transparent; border-radius: 9px; cursor: pointer; display: inline-flex; font: inherit; font-size: .82rem; font-weight: 650; justify-content: center; min-height: 42px; padding: .6rem .9rem; }
  .clear-button { background: #a13d31; color: white; }
  .clear-button:hover:not(:disabled) { background: #842f26; }
  .clear-button:disabled { cursor: not-allowed; opacity: .5; }
  .secondary-button { background: white; border-color: var(--line); color: var(--ink); }
  .secondary-button:hover { background: #f7f4f1; }
  .clear-button:focus-visible, .secondary-button:focus-visible { outline: 3px solid #2563eb; outline-offset: 3px; }
  .confirm-panel { align-items: center; background: #fff8f5; border: 1px solid #e9c8c1; border-radius: 12px; display: flex; flex-wrap: wrap; gap: 1rem; justify-content: space-between; margin-block-start: 1rem; padding: 1rem; }
  h3 { font-size: .92rem; font-weight: 680; }
  .confirm-panel p { color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: .35rem; max-width: 520px; }
  .confirm-actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  .status-message { color: var(--muted); font-size: .82rem; margin-block-start: .75rem; min-height: 1.3em; }
  .storage-warning { color: #8b3b2f; font-size: .84rem; margin-block-start: 1rem; }
  .inventory-list { border-block-start: 1px solid var(--line); list-style: none; margin: 1rem 0 0; padding: 0; }
  .inventory-list li { align-items: center; border-block-end: 1px solid var(--line); display: flex; font-size: .82rem; justify-content: space-between; min-height: 42px; padding-inline: .25rem; }
  .inventory-list li span:last-child { color: var(--muted); }
  .activity-list { list-style: none; padding: 0; margin-block-start: 12px; }
  .activity-list li { border-block-start: 1px solid var(--line); padding-block: 8px; font-size: .85rem; overflow-wrap: anywhere; }
  .activity-list time { display: block; color: var(--muted); font-size: .78rem; }
  .activity-action { margin-block-start: 6px; }
  .section-intro a { text-decoration: underline; }
  @media (max-width: 600px) {
    .settings-screen { padding: 1.2rem 1rem 2rem; }
    .storage-list > div { grid-template-columns: 1fr; gap: .15rem; }
    .confirm-panel { align-items: stretch; }
    .confirm-actions { flex-direction: column-reverse; }
  }
</style>
