<script lang="ts">
  import { untrack, type Snippet } from "svelte";

  let {
    open = $bindable(false),
    labelledby,
    label,
    id,
    width = "30rem",
    placement = "center",
    onopen,
    onclose,
    children,
  }: {
    open?: boolean;
    labelledby?: string;
    label?: string;
    id?: string;
    width?: string;
    /** "top" keeps a search dialog steady while its result list grows and shrinks. */
    placement?: "center" | "top";
    /** Runs after the dialog is shown, to move focus inside it. */
    onopen?: () => void;
    /** Runs after the dialog closed and focus went back to what opened it. */
    onclose?: () => void;
    children: Snippet;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let opener: Element | null = null;

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      opener = document.activeElement;
      dialog.showModal();
      untrack(() => onopen?.());
    } else if (!open && dialog.open) dialog.close();
  });

  function closed(): void {
    open = false;
    const target = opener;
    opener = null;
    if (target instanceof HTMLElement && target.isConnected) target.focus();
    onclose?.();
  }

  /** Browsers without `closedby` support: a click on the backdrop lands on the dialog itself. */
  function backdropClick(event: MouseEvent): void {
    if (event.target === dialog) dialog.close();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  {id}
  class="shell-dialog"
  class:top={placement === "top"}
  closedby="any"
  aria-labelledby={labelledby}
  aria-label={label}
  style:--shell-dialog-width={width}
  onclose={closed}
  onclick={backdropClick}
>
  {#if open}
    <div class="shell-dialog-body">
      {@render children()}
    </div>
  {/if}
</dialog>

<style>
  .shell-dialog {
    inline-size: min(var(--shell-dialog-width), calc(100% - 2rem));
    max-block-size: calc(100dvh - 2rem);
    margin: auto;
    border: 1px solid var(--line);
    border-radius: 1rem;
    corner-shape: squircle;
    background: var(--paper);
    padding: 0;
    color: var(--ink);
    box-shadow: 0 24px 60px color-mix(in oklab, var(--ink) 22%, transparent);
    overflow: clip;
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }

  .shell-dialog[open] {
    opacity: 1;
  }

  @starting-style {
    .shell-dialog[open] {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .shell-dialog {
      transform: translateY(6px) scale(0.985);
    }
    .shell-dialog[open] {
      transform: translateY(0) scale(1);
    }
    @starting-style {
      .shell-dialog[open] {
        transform: translateY(6px) scale(0.985);
      }
    }
  }

  .shell-dialog.top {
    margin-block-start: min(12vh, 6rem);
  }

  .shell-dialog::backdrop {
    background: rgb(0 0 0 / 0);
    backdrop-filter: blur(2px);
    transition-property: background-color, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }

  .shell-dialog[open]::backdrop {
    background: rgb(0 0 0 / 0.28);
  }

  @starting-style {
    .shell-dialog[open]::backdrop {
      background: rgb(0 0 0 / 0);
    }
  }

  .shell-dialog-body {
    max-block-size: calc(100dvh - 2rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
    padding: 1.25rem;
  }
</style>
