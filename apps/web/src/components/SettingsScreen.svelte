<script lang="ts">
  import { onMount } from "svelte";

  import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
  import { readLoadResult } from "~/lib/browser/storage";
  import { announceChange } from "~/scripts/load/state";

  let origin = $state("");
  let inventories = $state<LoadResult[]>([]);
  let storageAvailable = $state(true);
  let confirmingClear = $state(false);
  let status = $state("");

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

  function clearLoadedInventories(): void {
    if (!confirmingClear) return;

    try {
      const storage = window.sessionStorage;
      for (const source of SOURCE_IDS) storage.removeItem(`spoolsync:load:${source}`);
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
        <dd>Loaded inventories and review changes are kept for this tab. They are cleared when the tab closes.</dd>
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
        disabled={inventories.length === 0}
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
          <p>This removes only this app’s loaded inventory entries from this tab. You can load the exports again later.</p>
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
  @media (max-width: 600px) {
    .settings-screen { padding: 1.2rem 1rem 2rem; }
    .storage-list > div { grid-template-columns: 1fr; gap: .15rem; }
    .confirm-panel { align-items: stretch; }
    .confirm-actions { flex-direction: column-reverse; }
  }
</style>
