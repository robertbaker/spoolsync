<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { isTypingTarget } from "~/scripts/shortcuts";

  import type { PaletteDestination } from "../lib/palette-commands";
  import { ShortcutSequence } from "../lib/shell-shortcuts";
  import { openPalette, openShortcuts, shell } from "../lib/shell-state.svelte";
  import PaletteDialog from "./PaletteDialog.svelte";
  import PwaStatus from "./PwaStatus.svelte";
  import SetupGuide from "./SetupGuide.svelte";
  import ShortcutsDialog from "./ShortcutsDialog.svelte";
  import TourDialog from "./TourDialog.svelte";

  let { destinations, current, inventories, onRedraw }: {
    destinations: readonly PaletteDestination[];
    current: string;
    inventories: readonly LoadResult[];
    onRedraw: () => void;
  } = $props();

  const sequence = new ShortcutSequence();

  /** The first visible search field on the current screen. */
  function focusSearch(): boolean {
    const field = [
      ...document.querySelectorAll<HTMLInputElement>("#main-content input[type=search]"),
    ].find((input) => input.checkVisibility() && !input.disabled);
    if (!field) return false;
    field.focus();
    field.select();
    return true;
  }

  function keydown(event: KeyboardEvent): void {
    const shortcut = sequence.handle(event, {
      typing: isTypingTarget(document.activeElement),
      modalOpen: document.querySelector("dialog:modal") !== null,
      now: event.timeStamp,
    });
    if (!shortcut) return;
    switch (shortcut.kind) {
      case "palette":
        event.preventDefault();
        if (shell.paletteOpen) shell.paletteOpen = false;
        else if (document.querySelector("dialog:modal") === null) openPalette();
        break;
      case "help":
        event.preventDefault();
        openShortcuts();
        break;
      case "search":
        if (focusSearch()) event.preventDefault();
        break;
      case "go":
        event.preventDefault();
        location.hash = `/${shortcut.route}`;
        break;
      case "pending":
        break;
    }
  }
</script>

<svelte:window onkeydown={keydown} />

<PaletteDialog {destinations} {current} {inventories} {onRedraw} />
<ShortcutsDialog />
<SetupGuide />
<TourDialog />
<PwaStatus />
