<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    ASSISTANT_PROVIDERS,
    assistantTableFileName,
    assistantTableToCsv,
    type AssistantTable,
  } from "@spoolsync/core/assistant";

  import { tr } from "../../i18n";
  import { assistantChat } from "./assistant-chat.svelte";
  import AssistantVisual from "./AssistantVisual.svelte";

  let {
    onClose,
    panelStyle = "",
  }: {
    onClose: () => void;
    panelStyle?: string;
  } = $props();

  let draft = $state("");
  let showSettings = $state(false);
  let copiedId = $state<string | null>(null);
  let viewport = $state<HTMLElement>();
  let composer = $state<HTMLTextAreaElement>();

  async function copyReply(id: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copiedId = id;
      setTimeout(() => {
        if (copiedId === id) copiedId = null;
      }, 1500);
    } catch {
      // Clipboard unavailable in restricted contexts.
    }
  }

  onMount(() => {
    composer?.focus();
  });

  const providerLabel = $derived(ASSISTANT_PROVIDERS[assistantChat.config.provider].label);
  const subtitle = $derived(
    assistantChat.config.provider === "none"
      ? tr("app.ai.off")
      : `${providerLabel} · ${assistantChat.activeModel || tr("app.ai.noModel")}`,
  );

  $effect(() => {
    void assistantChat.entries.length;
    void assistantChat.thinking;
    void tick().then(() => {
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    });
  });

  function sendDraft(): void {
    const text = draft.trim();
    if (!text || assistantChat.busy) return;
    draft = "";
    void assistantChat.send(text);
  }

  function onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendDraft();
    }
  }

  function onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && showSettings) {
      event.stopPropagation();
      showSettings = false;
    }
  }

  function downloadTable(table: AssistantTable): void {
    const csv = assistantTableToCsv(table);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = assistantTableFileName(table.title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openAiSettings(): void {
    onClose();
    location.hash = "#/settings";
  }
</script>

<div
  id="spoolsync-assistant-panel"
  class="assistant-panel"
  style={panelStyle}
  role="dialog"
  aria-label={tr("app.ai.title")}
  tabindex="-1"
  onkeydown={onPanelKeydown}
>
  <header class="panel-header">
    <div class="header-copy">
      <h2>{tr("app.ai.title")}</h2>
      <p>{subtitle}</p>
    </div>
    <div class="header-actions">
      <button
        type="button"
        class="icon-btn"
        aria-label={tr("app.ai.quickLabel")}
        aria-expanded={showSettings}
        title={tr("app.ai.quick")}
        onclick={() => (showSettings = !showSettings)}
      >
        ⚙
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label={tr("app.ai.clearChat")}
        title={tr("app.ai.clearChat")}
        disabled={!assistantChat.entries.length}
        onclick={() => assistantChat.clear()}
      >
        ⌫
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label={tr("app.ai.close")}
        title={tr("app.ai.closeEsc")}
        onclick={onClose}
      >
        ✕
      </button>
    </div>
  </header>

  {#if showSettings}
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
      <button type="button" class="link-btn" onclick={openAiSettings}>
        {tr("app.ai.openSettings")}
      </button>
    </div>
  {/if}

  <div class="messages-viewport" bind:this={viewport}>
    {#if !assistantChat.entries.length}
      <div class="empty-state">
        <p class="empty-intro">
          {tr("app.ai.intro")}
        </p>
        {#if assistantChat.readinessError}
          <div class="setup-banner">
            <p>{assistantChat.readinessError}</p>
            <button type="button" class="primary-btn" onclick={openAiSettings}>
              {tr("app.ai.configure")}
            </button>
          </div>
        {/if}
        <div class="suggestions">
          {#each assistantChat.suggestions as suggestion (suggestion.text)}
            <button
              type="button"
              class="suggestion-btn"
              onclick={() => void assistantChat.send(suggestion.text)}
            >
              <strong>{suggestion.text}</strong>
              <span>{suggestion.reason}</span>
            </button>
          {/each}
        </div>
      </div>
    {:else}
      <div class="entries-list">
        {#each assistantChat.entries as entry (entry.id)}
          {#if entry.kind === "user"}
            <div class="msg msg-user">{entry.text}</div>
          {:else if entry.kind === "assistant"}
            <div class="msg msg-assistant">
              <div class="msg-body">{@html entry.html}</div>
              <button
                type="button"
                class="copy-btn"
                aria-label={tr("app.ai.copyMessage")}
                onclick={() => void copyReply(entry.id, entry.text)}
              >
                {copiedId === entry.id ? tr("app.ai.copied") : tr("app.ai.copy")}
              </button>
            </div>
          {:else if entry.kind === "tool"}
            <div class="tool-chip" data-status={entry.status}>
              <span>{entry.label}</span>
              {#if entry.detail && entry.status === "error"}
                <small>{entry.detail}</small>
              {/if}
            </div>
          {:else if entry.kind === "confirm"}
            <div class="confirm-card" data-status={entry.status}>
              <p>{entry.text}</p>
              {#if entry.status === "pending"}
                <div class="confirm-actions">
                  <button
                    type="button"
                    class="primary-btn"
                    onclick={() => assistantChat.resolveConfirmation(entry.callId, true)}
                  >
                    {tr("app.ai.approve")}
                  </button>
                  <button
                    type="button"
                    class="secondary-btn"
                    onclick={() => assistantChat.resolveConfirmation(entry.callId, false)}
                  >
                    {tr("app.ai.decline")}
                  </button>
                </div>
              {:else}
                <span class="confirm-state">
                  {entry.status === "approved" ? tr("app.ai.approved") : tr("app.ai.declined")}
                </span>
              {/if}
            </div>
          {:else if entry.kind === "table"}
            <div class="table-card">
              <div class="table-head">
                <div>
                  <h4>{entry.table.title}</h4>
                  <small>{tr("app.ai.rows", { count: entry.table.rows.length })}</small>
                </div>
                <button
                  type="button"
                  class="secondary-btn"
                  onclick={() => downloadTable(entry.table)}
                >
                  CSV
                </button>
              </div>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {#each entry.table.columns as col, cIdx (cIdx)}
                        <th>{col}</th>
                      {/each}
                    </tr>
                  </thead>
                  <tbody>
                    {#each entry.table.rows.slice(0, 8) as row, idx (idx)}
                      <tr>
                        {#each row as cell, cIdx (cIdx)}
                          <td>{cell ?? ""}</td>
                        {/each}
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
              {#if entry.table.rows.length > 8}
                <div class="table-more">
                  {tr("app.ai.firstRows", { count: entry.table.rows.length })}
                </div>
              {/if}
            </div>
          {:else if entry.kind === "visual"}
            <AssistantVisual visual={entry.visual} />
          {:else if entry.kind === "error"}
            <div class="error-banner" role="alert">
              <p>{entry.text}</p>
              {#if assistantChat.readinessError}
                <button type="button" class="secondary-btn" onclick={openAiSettings}>
                  {tr("app.ai.openSettings")}
                </button>
              {/if}
            </div>
          {/if}
        {/each}
      </div>
    {/if}

    {#if assistantChat.thinking}
      <div class="thinking-row" role="status">{assistantChat.thinking}</div>
    {/if}
  </div>

  <footer class="composer">
    <textarea
      bind:this={composer}
      bind:value={draft}
      rows="1"
      placeholder={tr("app.ai.ask")}
      aria-label={tr("app.ai.message")}
      onkeydown={onComposerKeydown}
    ></textarea>
    {#if assistantChat.busy}
      <button type="button" class="secondary-btn" onclick={() => assistantChat.stop()}>
        {tr("app.ai.stop")}
      </button>
    {:else}
      <button
        type="button"
        class="primary-btn"
        disabled={!draft.trim()}
        onclick={sendDraft}
      >
        {tr("app.ai.send")}
      </button>
    {/if}
  </footer>
</div>

<style>
  .assistant-panel {
    position: fixed;
    inset-block-end: 5.25rem;
    inset-inline-end: 1.25rem;
    z-index: 60;
    inline-size: min(26rem, calc(100vw - 2rem));
    block-size: min(40rem, calc(100dvh - 7rem));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--canvas);
    color: var(--ink);
    border: 1px solid var(--line-strong);
    border-radius: 18px;
    corner-shape: squircle;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  }
  @media (max-width: 767px) {
    .assistant-panel {
      inset: 0.5rem 0.5rem calc(4.75rem + env(safe-area-inset-bottom, 0px)) 0.5rem !important;
      inline-size: auto !important;
      block-size: auto !important;
    }
  }
  .panel-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.7rem 0.85rem;
    border-block-end: 1px solid var(--line);
    background: var(--paper);
  }
  .header-copy {
    flex: 1;
    min-inline-size: 0;
  }
  .header-copy h2 {
    margin: 0;
    font-size: 0.94rem;
    font-weight: 700;
  }
  .header-copy p {
    margin: 0;
    font-size: 0.75rem;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .header-actions {
    display: flex;
    gap: 0.25rem;
  }
  .icon-btn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 8px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    min-inline-size: 32px;
    min-block-size: 32px;
  }
  .icon-btn:hover:not(:disabled) {
    background: var(--canvas);
    border-color: var(--line);
  }
  .icon-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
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
    color: var(--primary);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  .messages-viewport {
    flex: 1;
    min-block-size: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  .empty-state {
    display: grid;
    gap: 0.8rem;
  }
  .empty-intro {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--muted);
  }
  .setup-banner {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 0.75rem;
    display: grid;
    gap: 0.55rem;
    font-size: 0.82rem;
  }
  .setup-banner p {
    margin: 0;
  }
  .suggestions {
    display: grid;
    gap: 0.45rem;
  }
  .suggestion-btn {
    text-align: start;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 11px;
    corner-shape: squircle;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    padding: 0.6rem 0.75rem;
    display: grid;
    gap: 0.15rem;
  }
  .suggestion-btn:hover {
    border-color: var(--primary);
  }
  .suggestion-btn strong {
    font-size: 0.82rem;
    font-weight: 600;
  }
  .suggestion-btn span {
    font-size: 0.74rem;
    color: var(--muted);
  }
  .entries-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  .msg {
    max-inline-size: 90%;
    padding: 0.55rem 0.75rem;
    border-radius: 12px;
    font-size: 0.84rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .msg-user {
    align-self: flex-end;
    background: var(--primary);
    color: #fff;
  }
  .msg-assistant {
    align-self: flex-start;
    background: var(--paper);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.35rem;
  }
  .msg-body {
    min-inline-size: 0;
  }
  .copy-btn {
    justify-self: end;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.7rem;
    padding: 0.15rem 0.45rem;
  }
  .copy-btn:hover {
    color: var(--ink);
    border-color: var(--line-strong);
  }
  .msg-assistant :global(p) {
    margin: 0 0 0.45rem;
  }
  .msg-assistant :global(p:last-child) {
    margin-block-end: 0;
  }
  .msg-assistant :global(ul),
  .msg-assistant :global(ol) {
    margin: 0.25rem 0 0.45rem 1.2rem;
    padding: 0;
  }
  .msg-assistant :global(code) {
    font-family: ui-monospace, monospace;
    font-size: 0.8em;
    background: var(--canvas);
    padding: 0.08rem 0.28rem;
    border-radius: 4px;
  }
  .msg-assistant :global(pre) {
    background: var(--canvas);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.5rem 0.65rem;
    overflow-x: auto;
    margin: 0.35rem 0;
    font-size: 0.78rem;
  }
  .msg-assistant :global(pre code) {
    background: transparent;
    padding: 0;
    font-size: inherit;
  }
  .msg-assistant :global(h3),
  .msg-assistant :global(h4),
  .msg-assistant :global(h5) {
    margin: 0.45rem 0 0.25rem;
    font-size: 0.86rem;
    font-weight: 650;
  }
  .msg-assistant :global(h3:first-child),
  .msg-assistant :global(h4:first-child),
  .msg-assistant :global(h5:first-child) {
    margin-block-start: 0;
  }
  .msg-assistant :global(a) {
    color: var(--primary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .tool-chip {
    align-self: flex-start;
    font-size: 0.74rem;
    color: var(--muted);
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 0.22rem 0.6rem;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .tool-chip[data-status="error"] {
    color: var(--danger, #b91c1c);
  }
  .confirm-card {
    background: var(--paper);
    border: 1px solid var(--primary);
    border-radius: 12px;
    padding: 0.7rem;
    display: grid;
    gap: 0.55rem;
    font-size: 0.82rem;
  }
  .confirm-card p {
    margin: 0;
    font-weight: 550;
  }
  .confirm-actions {
    display: flex;
    gap: 0.5rem;
  }
  .confirm-state {
    font-size: 0.76rem;
    color: var(--muted);
  }
  .table-card {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .table-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.55rem 0.7rem;
    border-block-end: 1px solid var(--line);
  }
  .table-head h4 {
    margin: 0;
    font-size: 0.82rem;
  }
  .table-head small {
    color: var(--muted);
    font-size: 0.72rem;
  }
  .table-scroll {
    overflow-x: auto;
  }
  .table-more {
    padding: 0.35rem 0.7rem;
    font-size: 0.72rem;
    color: var(--muted);
    border-block-start: 1px solid var(--line);
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 0.75rem;
  }
  th,
  td {
    padding: 0.35rem 0.55rem;
    border-block-end: 1px solid var(--line);
    text-align: start;
    white-space: nowrap;
  }
  .error-banner {
    background: color-mix(in srgb, var(--danger, #b91c1c) 12%, var(--paper));
    border: 1px solid var(--danger, #b91c1c);
    border-radius: 10px;
    padding: 0.55rem 0.7rem;
    font-size: 0.8rem;
    display: grid;
    gap: 0.45rem;
    justify-items: start;
  }
  .error-banner p {
    margin: 0;
  }
  .thinking-row {
    font-size: 0.78rem;
    color: var(--muted);
    font-style: italic;
  }
  .composer {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem;
    border-block-start: 1px solid var(--line);
    background: var(--paper);
  }
  .composer textarea {
    flex: 1;
    resize: none;
    field-sizing: content;
    max-block-size: 7rem;
    min-block-size: 2.35rem;
    background: var(--canvas);
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    color: var(--ink);
    font: inherit;
    font-size: 0.86rem;
    padding: 0.45rem 0.65rem;
  }
  .primary-btn,
  .secondary-btn {
    border-radius: 10px;
    corner-shape: squircle;
    cursor: pointer;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    min-block-size: 36px;
    padding: 0 0.85rem;
  }
  .primary-btn {
    background: var(--primary);
    border: 1px solid var(--primary);
    color: #fff;
  }
  .primary-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .secondary-btn {
    background: var(--canvas);
    border: 1px solid var(--line-strong);
    color: var(--ink);
  }
</style>
