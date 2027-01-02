<script lang="ts">
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { assistantChat } from "../assistant/assistant-chat.svelte";
  import { CLI_DOCS_URL } from "../command-palette/commands";
  import { revealSection } from "./reveal";
  import {
    openPalette,
    openSetup,
    openShortcuts,
    pwaActions,
    shell,
    startTour,
  } from "./shell-state.svelte";
  import ShellAppearance from "./ShellAppearance.svelte";

  // 24px stroke icon paths, one per footer entry.
  const icons = {
    ai: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
    tour: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
    setup: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6",
    keys: "M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8",
    changelog: "M12 8v4l3 2M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9M3 4v5h5",
    cli: "M4 5h16v14H4zM8 10l3 2-3 2M13 14h3",
  } as const;

  const mac = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform);
</script>

<div class="rail-actions">
  <ButtonRoot
    class="rail-search"
    data-tour="palette"
    aria-haspopup="dialog"
    aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
    onclick={() => openPalette()}
  >
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </svg>
    <span>{tr("app.shell.search")}</span>
    <kbd aria-hidden="true">{mac ? "⌘K" : "Ctrl K"}</kbd>
  </ButtonRoot>
  {#if shell.installAvailable}
    <ButtonRoot class="rail-action" onclick={() => pwaActions.install()}>
      {tr("app.shell.install")}
    </ButtonRoot>
  {/if}
  {#if shell.updateWaiting}
    <ButtonRoot class="rail-action" onclick={() => pwaActions.update()}>
      {tr("app.shell.update")}
    </ButtonRoot>
  {/if}
  <div class="rail-ai">
    <ButtonRoot
      class="rail-action"
      aria-haspopup="dialog"
      aria-keyshortcuts="Alt+A"
      onclick={() => assistantChat.toggle()}
    >
      <svg
        class="rail-icon"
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
        <path d={icons.ai} />
      </svg>{tr("app.ai.title")}
    </ButtonRoot>
  </div>
  <details class="rail-group">
    <summary>{tr("app.shell.help")}</summary>
    <div class="rail-help">
      <ButtonRoot class="rail-action" aria-haspopup="dialog" onclick={startTour}>
        <svg
          class="rail-icon"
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
          <path d={icons.tour} />
        </svg>{tr("app.shell.tour")}
      </ButtonRoot>
      <ButtonRoot class="rail-action" aria-haspopup="dialog" onclick={openSetup}>
        <svg
          class="rail-icon"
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
          <path d={icons.setup} />
        </svg>{tr("app.shell.setup")}
      </ButtonRoot>
      <ButtonRoot
        class="rail-action"
        aria-haspopup="dialog"
        aria-keyshortcuts="Shift+?"
        onclick={openShortcuts}
      >
        <svg
          class="rail-icon"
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
          <path d={icons.keys} />
        </svg>{tr("app.shell.shortcuts")}
      </ButtonRoot>
      <ButtonRoot class="rail-action" onclick={() => revealSection("settings", "changelog-title")}>
        <svg
          class="rail-icon"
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
          <path d={icons.changelog} />
        </svg>{tr("app.log.title")}
      </ButtonRoot>
      <a href={CLI_DOCS_URL} target="_blank" rel="noopener noreferrer">
        <svg
          class="rail-icon"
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
          <path d={icons.cli} />
        </svg>{tr("app.shell.cli")}<span class="visually-hidden">{tr("app.shell.newTab")}</span>
        <span aria-hidden="true" class="rail-out">↗</span>
      </a>
    </div>
  </details>
  <details class="rail-group">
    <summary>{tr("app.theme.title")}</summary>
    <ShellAppearance />
  </details>
</div>

<style>
  .rail-actions {
    display: grid;
    gap: 0.375rem;
    margin-block-end: 0.75rem;
    white-space: normal;
  }

  :global(.rail-search) {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 38px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    padding: 0 0.625rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    text-align: start;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  :global(.rail-search span) {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(.rail-search:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    color: var(--ink);
    box-shadow: var(--shadow-sm);
  }

  kbd {
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: var(--surface-subtle);
    box-shadow: 0 1px 0 var(--line);
    padding: 1px 5px;
    color: var(--muted);
    font-family: ui-monospace, monospace;
    font-size: 10.5px;
    font-weight: 600;
  }

  .rail-help {
    display: grid;
    gap: 0.125rem;
  }

  .rail-group summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-block-size: 32px;
    border-radius: 8px;
    padding: 0 0.5rem;
    color: var(--muted);
    cursor: pointer;
    font-size: 12.5px;
    list-style: none;
  }

  .rail-group summary::-webkit-details-marker {
    display: none;
  }
  .rail-group summary::after {
    content: "▾";
    font-size: 10px;
  }
  .rail-group[open] summary::after {
    rotate: 180deg;
  }
  .rail-group summary:hover {
    background: var(--secondary);
    color: var(--ink);
  }
  .rail-group summary:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .rail-group > :global(.rail-appearance),
  .rail-group > .rail-help {
    margin-block-start: 0.25rem;
  }

  .rail-group::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }

  .rail-group:not([open])::details-content {
    block-size: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .rail-group summary::after {
      transition: rotate 0.2s var(--ease-out, ease-out);
    }

    .rail-group::details-content {
      transition: block-size, content-visibility, display;
      transition-duration: 0.24s;
      transition-timing-function: var(--ease-out, ease-out);
      transition-behavior: allow-discrete;
    }

    :global(.rail-search:active),
    :global(.rail-action:active),
    .rail-help a:active {
      scale: 0.98;
    }
  }

  :global(.rail-action),
  .rail-help a {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-inline-size: 0;
    min-block-size: 32px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    padding: 0 0.5rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    line-height: 1.2;
    text-decoration: none;
    text-align: start;
  }

  .rail-help :global(.rail-icon) {
    flex: none;
    opacity: 0.8;
  }

  .rail-out {
    margin-inline-start: auto;
    font-size: 11px;
  }

  :global(.rail-action:hover),
  .rail-help a:hover {
    background: var(--secondary);
    color: var(--ink);
  }

  .rail-help a {
    color: var(--accent-text);
  }
</style>
