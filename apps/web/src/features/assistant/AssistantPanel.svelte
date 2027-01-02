<script lang="ts">
  import { ASSISTANT_PROVIDERS } from "@spoolsync/core/assistant";
  import { onMount, tick } from "svelte";

  import { tr } from "../../i18n";
  import { assistantChat } from "./assistant-chat.svelte";
  import AssistantQuickSettings from "./AssistantQuickSettings.svelte";
  import AssistantTableCard from "./AssistantTableCard.svelte";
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
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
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
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6" />
        </svg>
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label={tr("app.ai.clearChat")}
        title={tr("app.ai.clearChat")}
        disabled={!assistantChat.entries.length}
        onclick={() => assistantChat.clear()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
        </svg>
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label={tr("app.ai.close")}
        title={tr("app.ai.closeEsc")}
        onclick={onClose}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  </header>

  {#if showSettings}
    <AssistantQuickSettings onOpenSettings={openAiSettings} />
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
      <div class="entries-list" role="log" aria-label={tr("app.ai.title")}>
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
            <AssistantTableCard table={entry.table} />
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
      enterkeyhint="send"
      onkeydown={onComposerKeydown}
    ></textarea>
    {#if assistantChat.busy}
      <button type="button" class="secondary-btn" onclick={() => assistantChat.stop()}>
        {tr("app.ai.stop")}
      </button>
    {:else}
      <button type="button" class="primary-btn" disabled={!draft.trim()} onclick={sendDraft}>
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
    box-shadow: 0 20px 50px rgb(0 0 0 / 0.25);
  }
  @media (prefers-reduced-motion: no-preference) {
    .assistant-panel {
      transform-origin: bottom right;
      opacity: 1;
      translate: 0 0;
      scale: 1;
      transition:
        opacity 180ms ease-out,
        translate 220ms var(--ease-out, ease-out),
        scale 220ms var(--ease-out, ease-out);
    }
    @starting-style {
      .assistant-panel {
        opacity: 0;
        translate: 0 0.75rem;
        scale: 0.96;
      }
    }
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
    display: grid;
    place-items: center;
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
  .icon-btn:focus-visible,
  .copy-btn:focus-visible,
  .suggestion-btn:focus-visible,
  .primary-btn:focus-visible,
  .secondary-btn:focus-visible,
  .composer textarea:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .icon-btn {
      min-inline-size: 44px;
      min-block-size: 44px;
    }
    .copy-btn {
      min-block-size: 36px;
      padding-inline: 0.7rem;
    }
    .suggestion-btn {
      min-block-size: 44px;
    }
    .primary-btn,
    .secondary-btn {
      min-block-size: 44px;
    }
    .composer textarea {
      font-size: 16px;
      min-block-size: 44px;
    }
  }
  .messages-viewport {
    flex: 1;
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  .empty-state {
    display: grid;
    justify-items: stretch;
    gap: 0.8rem;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
  }
  .empty-state p {
    max-inline-size: none;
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
    background: var(--accent-soft);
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
    white-space: pre-wrap;
    align-self: flex-end;
    background: var(--primary);
    color: var(--primary-foreground);
  }
  .msg-assistant {
    align-self: flex-start;
    background: var(--paper);
    border: 1px solid var(--line);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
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
    margin: 0.25rem 0 0.45rem;
    margin-inline-start: 1.2rem;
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
    overscroll-behavior-x: contain;
    margin: 0.35rem 0;
    font-size: 0.78rem;
  }
  .msg-assistant :global(pre code) {
    background: transparent;
    padding: 0;
    font-size: inherit;
  }
  .msg-assistant :global(table) {
    display: block;
    overflow-x: auto;
    border-collapse: collapse;
    margin: 0.35rem 0;
    font-size: 0.78rem;
  }
  .msg-assistant :global(th),
  .msg-assistant :global(td) {
    border: 1px solid var(--line);
    padding: 0.2rem 0.45rem;
    text-align: start;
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
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .msg-assistant :global(a:hover) {
    text-decoration-thickness: 2px;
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
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1rem 0.35rem;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  .tool-chip[data-status="error"] {
    color: var(--danger);
  }
  .confirm-card {
    background: var(--paper);
    border: 1px solid color-mix(in oklab, var(--primary) 45%, var(--line));
    border-radius: var(--radius-md);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: 0.8rem;
    display: grid;
    gap: 0.6rem;
    font-size: 0.82rem;
  }
  .confirm-card p {
    margin: 0;
    font-weight: 550;
  }
  .confirm-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .confirm-state {
    font-size: 0.76rem;
    color: var(--muted);
  }
  .error-banner {
    background: color-mix(in oklab, var(--danger) 12%, var(--paper));
    border: 1px solid var(--danger);
    border-radius: 10px;
    padding: 0.55rem 0.7rem;
    font-size: 0.8rem;
    display: grid;
    gap: 0.45rem;
    justify-items: start;
    overflow-wrap: anywhere;
  }
  .error-banner p {
    margin: 0;
  }
  .thinking-row {
    font-size: 0.78rem;
    color: var(--muted);
    font-style: italic;
  }
  @media (prefers-reduced-motion: no-preference) {
    .thinking-row::after {
      content: "";
      display: inline-block;
      inline-size: 1.1em;
      margin-inline-start: 0.2em;
      text-align: start;
      animation: thinking-dots 1.2s steps(4, end) infinite;
    }
    @keyframes thinking-dots {
      0% {
        content: "";
      }
      25% {
        content: ".";
      }
      50% {
        content: "..";
      }
      75%,
      100% {
        content: "...";
      }
    }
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
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    color: var(--ink);
    font: inherit;
    font-size: 0.86rem;
    padding: 0.5rem 0.75rem;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .composer textarea:focus-visible {
    outline: none;
    border-color: var(--primary);
    background: var(--paper);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .primary-btn,
  .secondary-btn {
    border-radius: var(--radius-md);
    corner-shape: squircle;
    cursor: pointer;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 620;
    min-block-size: 36px;
    padding: 0 0.9rem;
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  .primary-btn {
    background: var(--primary);
    border: 1px solid var(--primary);
    color: var(--primary-foreground);
  }
  .primary-btn:hover:not(:disabled) {
    background: var(--primary-hover);
    border-color: var(--primary-hover);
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
  @media (prefers-reduced-motion: no-preference) {
    .primary-btn:not(:disabled):active,
    .secondary-btn:not(:disabled):active,
    .icon-btn:not(:disabled):active,
    .suggestion-btn:active,
    .copy-btn:active {
      scale: 0.97;
    }
  }
</style>
