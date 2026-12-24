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
    inline-size: 2.5rem;
    block-size: 2.5rem;
    border: 1px solid var(--primary);
    border-radius: 999px;
    background: var(--primary);
    color: var(--primary-foreground);
    font-size: 1.1rem;
    cursor: pointer;
  }
  .assistant-topbar:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  @media (max-width: 767.98px) {
    .assistant-topbar {
      display: grid;
    }
  }
</style>
