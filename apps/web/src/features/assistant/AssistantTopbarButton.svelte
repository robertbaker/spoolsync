<script lang="ts">
  import { tr } from "../../i18n";
  import { assistantChat } from "./assistant-chat.svelte";

  /** The assistant's launcher on phones, where a floating button would cover page content. */
</script>

{#if assistantChat.prefs.showFab}
  <button
    type="button"
    class="assistant-topbar"
    aria-label={tr("app.ai.openFab")}
    aria-expanded={assistantChat.open}
    aria-controls="spoolsync-assistant-panel"
    onclick={() => (assistantChat.open = !assistantChat.open)}
  >
    <span aria-hidden="true">✦</span>
  </button>
{/if}

<style>
  .assistant-topbar {
    display: none;
    flex: none;
    place-items: center;
    inline-size: 2.35rem;
    block-size: 2.35rem;
    border: 1px solid color-mix(in oklab, var(--primary) 85%, black);
    border-radius: 999px;
    background: var(--primary);
    color: var(--primary-foreground);
    font-size: 1.05rem;
    cursor: pointer;
    box-shadow: var(--shadow-sm);
    transition:
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  .assistant-topbar:hover {
    background: var(--primary-hover);
    box-shadow: 0 4px 14px -2px color-mix(in oklab, var(--primary) 36%, transparent);
  }
  .assistant-topbar:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
  @media (prefers-reduced-motion: no-preference) {
    .assistant-topbar:active {
      scale: 0.94;
    }
  }
  @media (max-width: 767.98px) {
    .assistant-topbar {
      display: grid;
    }
  }
</style>
