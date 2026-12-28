<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS } from "@spoolsync/core/core/model";

  import { copyText } from "../../browser/clipboard";
  import { download } from "../../browser/file-download";
  import { AlertDialog } from "../../components/starwind-primitives/alert-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import {
    clearSyncHistory,
    formatHistorySummary,
    syncHistoryFilename,
    syncHistoryJson,
    type SyncHistoryEntry,
    type SyncHistoryFilter,
  } from "./history-storage";

  let {
    filter = $bindable(),
    shown,
    total,
    disabled,
    onCleared,
  }: {
    filter: Required<SyncHistoryFilter>;
    shown: readonly SyncHistoryEntry[];
    total: number;
    /** Set while a rollback is open, so its saved data cannot be removed under it. */
    disabled: boolean;
    onCleared: () => void;
  } = $props();

  let status = $state("");
  let confirming = $state(false);

  async function copy(): Promise<void> {
    status = (await copyText(formatHistorySummary(shown)))
      ? tr("app.set.hist.copied")
      : tr("app.set.hist.copyFailed");
  }

  function exportJson(): void {
    download(syncHistoryFilename(new Date()), syncHistoryJson(shown), "application/json");
  }

  function clear(): void {
    clearSyncHistory();
    confirming = false;
    status = tr("app.set.hist.cleared");
    onCleared();
  }
</script>

{#if total}
  <div class="filters" role="group" aria-label={tr("app.set.hist.filters")}>
    <label>
      {tr("app.set.hist.service")}
      <select bind:value={filter.source}>
        <option value="all">{tr("app.set.hist.allServices")}</option>
        {#each SOURCE_IDS as id (id)}<option value={id}>{SOURCE_LABELS[id]}</option>{/each}
      </select>
    </label>
    <label>
      {tr("app.set.hist.method")}
      <select bind:value={filter.via}>
        <option value="all">{tr("app.set.hist.anyMethod")}</option>
        <option value="api">{tr("app.set.hist.api")}</option>
        <option value="download">{tr("app.set.hist.downloads")}</option>
      </select>
    </label>
    <label>
      {tr("app.set.hist.result")}
      <select bind:value={filter.outcome}>
        <option value="all">{tr("app.set.hist.anyResult")}</option>
        <option value="failed">{tr("app.set.hist.failed")}</option>
        <option value="succeeded">{tr("app.set.hist.succeeded")}</option>
      </select>
    </label>
    <input
      type="search"
      enterkeyhint="search"
      bind:value={filter.query}
      placeholder={tr("app.set.hist.search")}
      aria-label={tr("app.set.hist.search")}
      autocomplete="off"
      onkeydown={(event) => {
        if (event.key === "Escape" && filter.query) {
          event.preventDefault();
          filter.query = "";
        }
      }}
    />
  </div>
  <div class="button-row">
    <ButtonRoot class="button secondary" disabled={!shown.length} onclick={() => void copy()}>
      {tr("app.set.hist.copy")}
    </ButtonRoot>
    <ButtonRoot class="button secondary" disabled={!shown.length} onclick={exportJson}>
      {tr("app.set.hist.export")}
    </ButtonRoot>
    <AlertDialog.Root bind:open={confirming}>
      <AlertDialog.Trigger class="secondary-button" {disabled}>
        {tr("app.set.hist.clear")}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>
              {tr("app.set.hist.confirmTitle", { count: total })}
            </AlertDialog.Title>
            <AlertDialog.Description>{tr("app.set.hist.confirmText")}</AlertDialog.Description>
            <div class="alert-dialog-actions">
              <AlertDialog.Close class="secondary-button">
                {tr("app.set.hist.keep")}
              </AlertDialog.Close>
              <AlertDialog.Close class="clear-button confirm-clear" onclick={clear}>
                {tr("app.set.hist.clear")}
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  </div>
  <p class="count" role="status">
    {tr("app.set.hist.showing", { shown: shown.length, total })} {status}
  </p>
{:else if status}
  <p class="count" role="status">{status}</p>
{/if}

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.6rem;
    margin-block: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 650;
  }
  select,
  input {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    corner-shape: squircle;
    min-height: 40px;
    max-inline-size: 100%;
    padding-inline: 0.75rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover,
  input:hover {
    border-color: var(--line-strong);
  }
  input {
    flex: 1 1 10rem;
  }
  select:focus-visible,
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  @media (max-width: 520px) {
    .filters {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    label:first-child,
    input {
      grid-column: 1 / -1;
    }
    select {
      inline-size: 100%;
    }
  }
  .count {
    color: var(--muted);
    font-size: 0.8rem;
    margin-block-start: 0.5rem;
  }
</style>
