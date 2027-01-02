<script lang="ts">
  import type { SelectionDirection } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let {
    canUndo,
    canRedo,
    onRestore,
    label,
    undoText,
    redoText,
  }: {
    canUndo: boolean;
    canRedo: boolean;
    onRestore: (direction: SelectionDirection) => void;
    label?: string;
    undoText?: string;
    redoText?: string;
  } = $props();
</script>

<div class="button-row" role="group" aria-label={label ?? tr("app.history.label")}>
  <ButtonRoot
    class="button secondary"
    disabled={!canUndo}
    focusableWhenDisabled
    aria-keyshortcuts="Control+Z Meta+Z"
    onclick={() => {
      if (canUndo) onRestore("undo");
    }}
  >
    {undoText ?? tr("app.history.undo")}
  </ButtonRoot>
  <ButtonRoot
    class="button secondary"
    disabled={!canRedo}
    focusableWhenDisabled
    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
    onclick={() => {
      if (canRedo) onRestore("redo");
    }}
  >
    {redoText ?? tr("app.history.redo")}
  </ButtonRoot>
</div>
