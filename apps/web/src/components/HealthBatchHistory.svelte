<script lang="ts">
  import type { HealthBatchSnapshot, HistoryDirection } from "../lib/health-batch";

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

<style>
  .button[aria-disabled="true"] { cursor: not-allowed; opacity: .5; }
  .button[aria-disabled="true"]:hover { background: var(--paper); }
  .history-status { color: var(--muted); font-size: 13px; }
  .history-status:not(:empty) { margin-block-start: 6px; }
</style>
