<script lang="ts">
  import type { SelectionDirection } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { canUndo, canRedo, onRestore, label = "Selection history", undoText = "Undo selection", redoText = "Redo selection" }: {
    canUndo: boolean;
    canRedo: boolean;
    onRestore: (direction: SelectionDirection) => void;
    label?: string;
    undoText?: string;
    redoText?: string;
  } = $props();
</script>

<div class="button-row" role="group" aria-label={label}>
  <ButtonRoot class="button secondary" disabled={!canUndo} focusableWhenDisabled
    aria-keyshortcuts="Control+Z Meta+Z" onclick={() => { if (canUndo) onRestore("undo"); }}>{undoText}</ButtonRoot>
  <ButtonRoot class="button secondary" disabled={!canRedo} focusableWhenDisabled
    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y" onclick={() => { if (canRedo) onRestore("redo"); }}>{redoText}</ButtonRoot>
</div>
