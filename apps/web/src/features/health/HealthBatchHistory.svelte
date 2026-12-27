<script lang="ts">
  import type { HealthBatchSnapshot, HistoryDirection } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";

  let {
    batch,
    onRestore,
    disabled = false,
  }: {
    batch: HealthBatchSnapshot;
    onRestore: (direction: HistoryDirection) => void;
    disabled?: boolean;
  } = $props();
</script>

<div class="button-row" role="group" aria-label={tr("app.hb.label")}>
  <ButtonRoot
    class="button secondary"
    disabled={disabled || !batch.canUndo}
    focusableWhenDisabled
    onclick={() => !disabled && batch.canUndo && onRestore("undo")}
  >
    {tr("app.hb.undo")}
  </ButtonRoot>
  <ButtonRoot
    class="button secondary"
    disabled={disabled || !batch.canRedo}
    focusableWhenDisabled
    onclick={() => !disabled && batch.canRedo && onRestore("redo")}
  >
    {tr("app.hb.redo")}
  </ButtonRoot>
</div>
<p class="history-status" role="status">{batch.announcement}</p>
{#if batch.canUndo || batch.canRedo}
  <Collapsible.Root class="history-log">
    <Collapsible.Trigger class="history-log-trigger">{tr("app.hb.log")}</Collapsible.Trigger>
    <Collapsible.Panel>
      <ol aria-label={tr("app.hb.logLabel")}>
        {#each batch.redoActions as action}
          <li>
            {tr("app.hb.undone", { action: `${action[0]?.toUpperCase()}${action.slice(1)}` })}
          </li>
        {/each}
        {#each batch.undoActions as action}
          <li>{action[0]?.toUpperCase()}{action.slice(1)}</li>
        {/each}
      </ol>
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  :global(.button[aria-disabled="true"]) {
    cursor: not-allowed;
    opacity: 0.55;
  }
  :global(.button.secondary[aria-disabled="true"]:hover) {
    background: var(--paper);
    border-color: var(--line-strong);
  }
  .button-row {
    margin-block-start: 8px;
  }
  .history-status {
    color: var(--muted);
    font-size: 13px;
  }
  .history-status:not(:empty) {
    margin-block-start: 6px;
  }
  :global(.history-log) {
    margin-block: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  :global(.history-log-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-block-size: 34px;
    border: 0;
    background: transparent;
    padding: 0 8px;
    margin-inline-start: -8px;
    border-radius: var(--radius-sm);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.history-log-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 15px;
    font-weight: 600;
  }
  :global(.history-log-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.history-log-trigger:hover) {
    background: var(--secondary);
  }
  :global(.history-log-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.history-log) ol {
    padding: 10px 14px 10px 30px;
    list-style: decimal;
    margin-block-start: 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  :global(.history-log) ol li {
    margin-block-end: 4px;
    line-height: 1.5;
  }
  :global(.history-log) ol li:last-child {
    margin-block-end: 0;
  }
</style>
