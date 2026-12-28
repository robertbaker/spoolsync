<script lang="ts">
  import { tick } from "svelte";

  import { AlertDialog } from "../../components/starwind-primitives/alert-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { savedGroupDescription, savedGroupLabel, tr } from "../../i18n";
  import { announceConnectionChange } from "../sources/connection-events";
  import { announceChange } from "../sources/load-state";
  import {
    forgetEverything,
    forgetGroup,
    formatBytes,
    listSavedData,
    type SavedItem,
  } from "./saved-data";
  import { applySavedAppearance } from "./theme-settings";

  let {
    revision = 0,
    onForgotten,
  }: {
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
    status = tr("app.set.saved.forgot", { group: savedGroupLabel(item.group.id), count: removed });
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
    status = tr("app.set.saved.forgotAll", { count: removed });
    await tick();
    heading?.focus();
  }
</script>

<section class="settings-section" aria-labelledby="saved-data-title">
  <div class="section-intro">
    <h2 id="saved-data-title" tabindex="-1" bind:this={heading}>{tr("app.set.saved.title")}</h2>
    <p>{tr("app.set.saved.hint")}</p>
  </div>

  {#if items.length}
    <p class="saved-total">
      {tr("app.set.saved.total", { count: items.length, size: formatBytes(totalBytes) })}
    </p>
    <ul class="saved-list" bind:this={list} aria-label={tr("app.set.saved.list")}>
      {#each items as item, index (item.group.id)}
        <li>
          <div class="saved-text">
            <p class="saved-label">{savedGroupLabel(item.group.id)}</p>
            <p class="saved-description">{savedGroupDescription(item.group.id)}</p>
            <p class="saved-size">
              {tr("app.set.entries", { count: item.keys.length })} · {formatBytes(item.bytes)}
            </p>
          </div>
          <ButtonRoot
            class="clear-button quiet-clear forget-one"
            data-forget-group={item.group.id}
            aria-label={tr("app.set.saved.forgetLabel", { group: savedGroupLabel(item.group.id) })}
            onclick={() => forget(item, index)}
          >
            {tr("app.set.saved.forget")}
          </ButtonRoot>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="saved-empty">{tr("app.set.saved.empty")}</p>
  {/if}

  <div class="saved-actions">
    {#if items.length}
      <AlertDialog.Root bind:open={confirmingAll}>
        <AlertDialog.Trigger class="clear-button quiet-clear">
          {tr("app.set.saved.forgetAll")}
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>{tr("app.set.saved.confirmTitle")}</AlertDialog.Title>
              <AlertDialog.Description>
                {tr("app.set.saved.confirmText")}
              </AlertDialog.Description>
              <div class="alert-dialog-actions">
                <AlertDialog.Close class="secondary-button">
                  {tr("app.set.saved.keepAll")}
                </AlertDialog.Close>
                <AlertDialog.Close class="clear-button confirm-clear" onclick={forgetAll}>
                  {tr("app.set.saved.forgetAll")}
                </AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    {/if}
    {#if changed}
      <ButtonRoot class="secondary-button" onclick={() => location.reload()}>
        {tr("app.set.reload")}
      </ButtonRoot>
    {/if}
  </div>
  <p class="saved-status" role="status">
    {status}{changed ? ` ${tr("app.saved.reloadNote")}` : ""}
  </p>
</section>

<style>
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.08rem;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  h2:focus {
    outline: none;
  }
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.55;
    margin-block-start: 0.35rem;
  }
  .saved-total {
    color: var(--muted);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
    margin-block-start: 1rem;
  }
  .saved-list {
    border-block-start: 1px solid var(--line);
    list-style: none;
    margin: 0.6rem 0 0;
    padding: 0;
  }
  .saved-list li {
    align-items: flex-start;
    border-block-end: 1px solid var(--line);
    display: flex;
    gap: 1rem;
    justify-content: space-between;
    padding: 0.85rem 0.5rem;
    margin-inline: -0.5rem;
    border-radius: var(--radius-sm);
    transition: background-color 120ms var(--ease-out);
  }
  .saved-text {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .saved-list li:hover {
    background: color-mix(in oklab, var(--secondary) 55%, transparent);
  }
  .saved-label {
    font-size: 0.88rem;
    font-weight: 650;
  }
  .saved-description,
  .saved-size {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 0.2rem;
    font-variant-numeric: tabular-nums;
  }
  .saved-empty {
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 0.85rem;
    margin-block-start: 1rem;
    padding: 1.1rem;
    text-align: center;
  }
  .saved-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin-block-start: 1rem;
  }
  .saved-actions:empty {
    display: none;
  }
  .saved-status {
    color: var(--muted);
    font-size: 0.8rem;
    margin-block-start: 0.75rem;
    min-height: 1.2em;
  }
  .saved-list li :global(.forget-one) {
    flex: none;
    min-height: 36px;
    padding-block: 0.35rem;
  }
  @media (max-width: 480px) {
    .saved-list li {
      flex-direction: column;
      gap: 0.5rem;
    }
    .saved-list li :global(.forget-one) {
      min-height: 42px;
    }
  }
</style>
