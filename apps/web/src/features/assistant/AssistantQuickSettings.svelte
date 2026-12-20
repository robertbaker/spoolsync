<script lang="ts">
  import { tr } from "../../i18n";
  import { assistantChat } from "./assistant-chat.svelte";

  let { onOpenSettings }: { onOpenSettings: () => void } = $props();
</script>

<div class="quick-settings">
  <div class="qs-field">
    <span class="qs-label-row">
      <label for="assistant-qs-model">{tr("app.ai.modelOverride")}</label>
      <button
        type="button"
        class="link-btn"
        disabled={assistantChat.modelsLoading || assistantChat.config.provider === "none"}
        onclick={() => void assistantChat.refreshModels()}
      >
        {assistantChat.modelsLoading ? tr("app.ai.loading") : tr("app.ai.fetchModels")}
      </button>
    </span>
    <input
      id="assistant-qs-model"
      type="text"
      list="assistant-qs-model-list"
      value={assistantChat.prefs.model}
      placeholder={assistantChat.config.model || tr("app.ai.useDefault")}
      oninput={(e) =>
        assistantChat.updatePrefs({ model: (e.currentTarget as HTMLInputElement).value })}
    />
    {#if assistantChat.models.length}
      <datalist id="assistant-qs-model-list">
        {#each assistantChat.models as m (m.id)}
          <option value={m.id}>{m.label}</option>
        {/each}
      </datalist>
    {/if}
    {#if assistantChat.modelsError}
      <small class="qs-err">{assistantChat.modelsError}</small>
    {/if}
  </div>
  <label class="qs-toggle">
    <input
      type="checkbox"
      checked={assistantChat.prefs.showFab}
      onchange={(e) =>
        assistantChat.updatePrefs({ showFab: (e.currentTarget as HTMLInputElement).checked })}
    />
    <span>{tr("app.ai.showFab")}</span>
  </label>
  {#if assistantChat.prefs.showFab && assistantChat.prefs.fabDock}
    <button
      type="button"
      class="link-btn"
      onclick={() => assistantChat.updatePrefs({ fabDock: null })}
    >
      {tr("app.ai.resetFab")}
    </button>
  {/if}
  <button type="button" class="link-btn" onclick={onOpenSettings}>
    {tr("app.ai.openSettings")}
  </button>
</div>

<style>
  .quick-settings {
    display: grid;
    gap: 0.55rem;
    padding: 0.75rem 0.85rem;
    background: var(--paper);
    border-block-end: 1px solid var(--line);
    font-size: 0.8rem;
  }
  .qs-field {
    display: grid;
    gap: 0.25rem;
  }
  .qs-label-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .qs-err {
    color: var(--danger, #b91c1c);
  }
  .qs-field input {
    background: var(--canvas);
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    color: var(--ink);
    font: inherit;
    padding: 0.4rem 0.6rem;
  }
  .qs-toggle {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .link-btn {
    justify-self: start;
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  .link-btn:hover {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 2px;
  }
</style>
