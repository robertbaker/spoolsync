<script lang="ts">
  import { CLI_DOCS_URL, WEBSITE_URL } from "../command-palette/commands";
  import { openPalette, openSetup, openShortcuts, pwaActions, shell, startTour } from "./shell-state.svelte";
  import { assistantChat } from "../assistant/assistant-chat.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  const mac = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform);
</script>

<div class="rail-actions">
  <ButtonRoot class="rail-search" data-tour="palette" aria-haspopup="dialog"
    aria-keyshortcuts={mac ? "Meta+K" : "Control+K"} onclick={() => openPalette()}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" />
    </svg>
    <span>{tr("app.shell.search")}</span>
    <kbd aria-hidden="true">{mac ? "⌘K" : "Ctrl K"}</kbd>
  </ButtonRoot>
  {#if shell.installAvailable}
    <ButtonRoot class="rail-action" onclick={() => pwaActions.install()}>{tr("app.shell.install")}</ButtonRoot>
  {/if}
  {#if shell.updateWaiting}
    <ButtonRoot class="rail-action" onclick={() => pwaActions.update()}>{tr("app.shell.update")}</ButtonRoot>
  {/if}
  <div class="rail-help">
    <ButtonRoot class="rail-action" aria-haspopup="dialog" aria-keyshortcuts="Alt+A" onclick={() => assistantChat.toggle()}>{tr("app.ai.title")}</ButtonRoot>
    <ButtonRoot class="rail-action" aria-haspopup="dialog" onclick={startTour}>{tr("app.shell.tour")}</ButtonRoot>
    <ButtonRoot class="rail-action" aria-haspopup="dialog" onclick={openSetup}>{tr("app.shell.setup")}</ButtonRoot>
    <ButtonRoot class="rail-action" aria-haspopup="dialog" aria-keyshortcuts="Shift+?" onclick={openShortcuts}>{tr("app.shell.shortcuts")}</ButtonRoot>
  </div>
  <div class="rail-links">
    <a href={WEBSITE_URL} target="_blank" rel="noopener noreferrer">{tr("app.shell.website")}<span class="visually-hidden"> {tr("app.shell.newTab")}</span> <span aria-hidden="true">↗</span></a>
    <a href={CLI_DOCS_URL} target="_blank" rel="noopener noreferrer">{tr("app.shell.cli")}<span class="visually-hidden"> {tr("app.shell.newTab")}</span> <span aria-hidden="true">↗</span></a>
  </div>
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
    gap: 0.375rem;
    min-block-size: 40px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    padding: 0 0.5rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    text-align: start;
  }

  :global(.rail-search span) {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(.rail-search:hover) {
    border-color: var(--primary);
    color: var(--ink);
  }

  kbd {
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0 0.25rem;
    font-family: ui-monospace, monospace;
    font-size: 10.5px;
  }

  .rail-help,
  .rail-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.125rem 0.25rem;
  }

  :global(.rail-action),
  .rail-links a {
    min-block-size: 32px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    padding: 0 0.5rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    line-height: 32px;
    text-decoration: none;
    text-align: start;
  }

  :global(.rail-action:hover),
  .rail-links a:hover {
    background: var(--secondary);
    color: var(--ink);
  }

  .rail-links a {
    color: var(--accent-text);
  }
</style>
