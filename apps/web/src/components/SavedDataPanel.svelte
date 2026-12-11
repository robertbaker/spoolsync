<script lang="ts">
  import { tick } from "svelte";

  import { forgetEverything, forgetGroup, formatBytes, listSavedData, type SavedItem } from "~/lib/saved-data";
  import { announceConnectionChange } from "~/scripts/connections/events";
  import { announceChange } from "~/scripts/load/state";
  import { applySavedAppearance } from "../lib/theme-settings";
  import { AlertDialog } from "./starwind-primitives/alert-dialog";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { revision = 0, onForgotten }: {
    /** Bump to re-read storage after another panel changed it. */
    revision?: number;
    onForgotten: () => void;
  } = $props();

  let items = $state.raw<SavedItem[]>([]);
  let status = $state("");
  let changed = $state(false);
  let confirmingAll = $state(false);
  let list = $state<HTMLUListElement>();
  let heading = $state<HTMLHeadingElement>();

  const totalBytes = $derived(items.reduce((sum, item) => sum + item.bytes, 0));

  function read(): void {
    try {
      items = listSavedData();
    } catch {
      items = [];
    }
  }

  $effect(() => {
    void revision;
    read();
  });

  /** Tells the app what went away: connections and inventories reset its loaded state. */
  function announce(groupIds: readonly string[] | "all"): void {
    applySavedAppearance();
    if (groupIds === "all" || groupIds.includes("connections")) announceConnectionChange();
    if (groupIds === "all" || groupIds.includes("inventories")) announceChange();
    changed = true;
    onForgotten();
  }

  async function forget(item: SavedItem, index: number): Promise<void> {
    const removed = forgetGroup(item.group.id);
    announce([item.group.id]);
    read();
    status = `Forgot ${item.group.label} (${removed} ${removed === 1 ? "entry" : "entries"}).`;
    await tick();
    const buttons = list?.querySelectorAll<HTMLButtonElement>("button[data-forget-group]");
    const next = buttons?.[Math.min(index, buttons.length - 1)];
    if (next) next.focus();
    else heading?.focus();
  }

  async function forgetAll(): Promise<void> {
    const removed = forgetEverything();
    announce("all");
    read();
    status = `Forgot everything SpoolSync saved in this browser (${removed} ${removed === 1 ? "entry" : "entries"}).`;
    await tick();
    heading?.focus();
  }
</script>

<section class="settings-section" aria-labelledby="saved-data-title">
  <div class="section-intro">
    <h2 id="saved-data-title" tabindex="-1" bind:this={heading}>Saved in this browser</h2>
    <p>SpoolSync remembers these so things are ready when you come back. They never leave this browser. Forget a group to remove just that part.</p>
  </div>

  {#if items.length}
    <p class="saved-total">{items.length} {items.length === 1 ? "group" : "groups"} · {formatBytes(totalBytes)}</p>
    <ul class="saved-list" bind:this={list} aria-label="Saved data groups">
      {#each items as item, index (item.group.id)}
        <li>
          <div class="saved-text">
            <p class="saved-label">{item.group.label}</p>
            <p class="saved-description">{item.group.description}</p>
            <p class="saved-size">{item.keys.length} {item.keys.length === 1 ? "entry" : "entries"} · {formatBytes(item.bytes)}</p>
          </div>
          <ButtonRoot class="secondary-button" data-forget-group={item.group.id} aria-label={`Forget ${item.group.label}`} onclick={() => forget(item, index)}>Forget</ButtonRoot>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="saved-empty">Nothing is saved.</p>
  {/if}

  <div class="saved-actions">
    {#if items.length}
      <AlertDialog.Root bind:open={confirmingAll}>
        <AlertDialog.Trigger class="clear-button">Forget everything</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>Forget everything SpoolSync saved?</AlertDialog.Title>
              <AlertDialog.Description>
                This removes connections, preferences, history, match answers, and the inventories loaded in this tab. It cannot be undone; download a backup first if you may want them back.
              </AlertDialog.Description>
              <div class="alert-dialog-actions">
                <AlertDialog.Close class="secondary-button">Keep everything</AlertDialog.Close>
                <AlertDialog.Close class="clear-button confirm-clear" onclick={forgetAll}>Forget everything</AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    {/if}
    {#if changed}
      <ButtonRoot class="secondary-button" onclick={() => location.reload()}>Reload the app</ButtonRoot>
    {/if}
  </div>
  <p class="saved-status" role="status">{status}{changed ? " Reload the app so every screen forgets it too." : ""}</p>
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  h2:focus { outline: none; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .saved-total { color: var(--muted); font-size: .82rem; margin-block-start: 1rem; }
  .saved-list { border-block-start: 1px solid var(--line); list-style: none; margin: .6rem 0 0; padding: 0; }
  .saved-list li { align-items: flex-start; border-block-end: 1px solid var(--line); display: flex; gap: 1rem; justify-content: space-between; padding-block: .85rem; }
  .saved-text { min-inline-size: 0; }
  .saved-label { font-size: .88rem; font-weight: 650; }
  .saved-description, .saved-size { color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: .2rem; }
  .saved-empty { border: 1px dashed var(--line-strong); border-radius: 10px; color: var(--muted); font-size: .85rem; margin-block-start: 1rem; padding: 1rem; text-align: center; }
  .saved-actions { display: flex; flex-wrap: wrap; gap: .55rem; margin-block-start: 1rem; }
  .saved-actions:empty { display: none; }
  .saved-status { color: var(--muted); font-size: .8rem; margin-block-start: .75rem; min-height: 1.2em; }
  @media (max-width: 480px) {
    .saved-list li { flex-direction: column; gap: .5rem; }
  }
</style>
