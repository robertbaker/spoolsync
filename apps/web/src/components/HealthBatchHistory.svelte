<script lang="ts">
  import type { HealthBatchSnapshot, HistoryDirection } from "@spoolsync/core/workflow";

  let { batch, onRestore, disabled = false }: {
    batch: HealthBatchSnapshot;
    onRestore: (direction: HistoryDirection) => void;
    disabled?: boolean;
  } = $props();
</script>

<div class="button-row" role="group" aria-label="Staged fix history">
  <button
    class="button secondary"
    type="button"
    aria-disabled={disabled || !batch.canUndo}
    onclick={() => !disabled && batch.canUndo && onRestore("undo")}
  >Undo staged change</button>
  <button
    class="button secondary"
    type="button"
    aria-disabled={disabled || !batch.canRedo}
    onclick={() => !disabled && batch.canRedo && onRestore("redo")}
  >Redo staged change</button>
</div>
<p class="history-status" role="status">{batch.announcement}</p>
{#if batch.canUndo || batch.canRedo}
  <details class="history-log">
    <summary>Batch history</summary>
    <ol aria-label="Staged changes, newest first">
      {#each batch.redoActions as action}
        <li>{action[0]?.toUpperCase()}{action.slice(1)} · Undone</li>
      {/each}
      {#each batch.undoActions as action}
        <li>{action[0]?.toUpperCase()}{action.slice(1)}</li>
      {/each}
    </ol>
  </details>
{/if}

<style>
  .button[aria-disabled="true"] { cursor: not-allowed; opacity: .5; }
  .button[aria-disabled="true"]:hover { background: var(--paper); }
  .history-status { color: var(--muted); font-size: 13px; }
  .history-status:not(:empty) { margin-block-start: 6px; }
  .history-log { margin-block: 8px; font-size: 13px; color: var(--muted); }
  .history-log summary { cursor: pointer; font-weight: 650; }
  .history-log ol { padding-inline-start: 20px; list-style: decimal; }
</style>
