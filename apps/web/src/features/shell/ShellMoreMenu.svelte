<script lang="ts">
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { CLI_DOCS_URL, WEBSITE_URL } from "../command-palette/commands";
  import { revealSection } from "./reveal";
  import {
    openPalette,
    openSetup,
    openShortcuts,
    pwaActions,
    shell,
    startTour,
  } from "./shell-state.svelte";

  let {
    items,
    section,
  }: {
    /** Destinations that do not fit the bottom bar. */
    items: readonly { id: string; label: string }[];
    section: string;
  } = $props();

  let menu = $state<HTMLElement>();
  const active = $derived(items.find((item) => item.id === section));

  function run(action: () => void): void {
    menu?.hidePopover();
    action();
  }
</script>

<ButtonRoot
  class={`more-button${active ? " active" : ""}`}
  popovertarget="shell-more-menu"
  data-tour="nav-more"
>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
  <span>
    {tr("app.shell.more")}{#if active}
      <span class="visually-hidden">, {tr("app.shell.moreOpen", { screen: active.label })}</span>
    {/if}
  </span>
</ButtonRoot>

<div
  id="shell-more-menu"
  class="more-menu"
  popover="auto"
  bind:this={menu}
  aria-label={tr("app.shell.more")}
>
  <nav aria-label={tr("app.shell.moreScreens")}>
    <ul>
      {#each items as item (item.id)}
        <li>
          <a
            href={`#/${item.id}`}
            data-tour={`more-${item.id}`}
            aria-current={section === item.id ? "page" : undefined}
            onclick={() => menu?.hidePopover()}
          >
            {item.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
  <div class="more-actions">
    <ButtonRoot aria-haspopup="dialog" onclick={() => run(() => openPalette())}>
      {tr("app.shell.search")}
    </ButtonRoot>
    {#if shell.installAvailable}
      <ButtonRoot onclick={() => run(pwaActions.install)}>{tr("app.shell.install")}</ButtonRoot>
    {/if}
    {#if shell.updateWaiting}
      <ButtonRoot onclick={() => run(pwaActions.update)}>{tr("app.shell.update")}</ButtonRoot>
    {/if}
    <ButtonRoot onclick={() => run(startTour)}>{tr("app.shell.tour")}</ButtonRoot>
    <ButtonRoot aria-haspopup="dialog" onclick={() => run(openSetup)}>
      {tr("app.shell.setup")}
    </ButtonRoot>
    <ButtonRoot aria-haspopup="dialog" onclick={() => run(openShortcuts)}>
      {tr("app.shell.shortcuts")}
    </ButtonRoot>
    <ButtonRoot onclick={() => run(() => revealSection("settings", "changelog-title"))}>
      {tr("app.log.title")}
    </ButtonRoot>
    <a
      href={WEBSITE_URL}
      target="_blank"
      rel="noopener noreferrer"
      onclick={() => menu?.hidePopover()}
    >
      {tr("app.shell.website")}<span class="visually-hidden">{tr("app.shell.newTab")}</span>
      <span aria-hidden="true">↗</span>
    </a>
    <a
      href={CLI_DOCS_URL}
      target="_blank"
      rel="noopener noreferrer"
      onclick={() => menu?.hidePopover()}
    >
      {tr("app.shell.cli")}<span class="visually-hidden">{tr("app.shell.newTab")}</span>
      <span aria-hidden="true">↗</span>
    </a>
  </div>
</div>

<style>
  :global(.more-button) {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    inline-size: 100%;
    min-block-size: 48px;
    border: 0;
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: transparent;
    padding: 4px 2px;
    color: color-mix(in oklab, var(--ink) 74%, transparent);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 560;
    line-height: 1.1;
    touch-action: manipulation;
    transition:
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }

  :global(.more-button:hover) {
    background: color-mix(in oklab, var(--secondary) 75%, transparent);
    color: var(--ink);
  }

  :global(.more-button:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
    box-shadow: 0 0 0 3px var(--ring);
  }

  :global(.more-button.active) {
    background: var(--accent-soft);
    color: var(--accent-text);
    font-weight: 660;
  }

  :global(.more-button.active::after) {
    content: "";
    position: absolute;
    inset-block-start: 3px;
    inline-size: 1.25rem;
    block-size: 2.5px;
    border-radius: 9999px;
    background: var(--primary);
  }

  .more-menu {
    position: fixed;
    inset: auto max(0.75rem, env(safe-area-inset-right, 0px))
      calc(max(0.75rem, env(safe-area-inset-bottom, 0px)) + 4.25rem) auto;
    inline-size: min(17rem, calc(100% - 1.5rem));
    max-block-size: calc(100dvh - 6rem);
    margin: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--surface-elevated) 96%, transparent);
    backdrop-filter: blur(14px) saturate(140%);
    padding: 0.4rem;
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  .more-menu:popover-open {
    opacity: 1;
  }

  .more-menu::backdrop {
    background: color-mix(in oklab, var(--ink) 20%, transparent);
    backdrop-filter: blur(2px);
    opacity: 0;
    transition-property: opacity, display, overlay;
    transition-duration: 0.18s;
    transition-behavior: allow-discrete;
  }

  .more-menu:popover-open::backdrop {
    opacity: 1;
  }

  @starting-style {
    .more-menu:popover-open::backdrop {
      opacity: 0;
    }
  }

  @starting-style {
    .more-menu:popover-open {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .more-menu {
      transform-origin: bottom right;
      transform: translateY(8px) scale(0.96);
    }

    .more-menu:popover-open {
      transform: translateY(0) scale(1);
    }

    @starting-style {
      .more-menu:popover-open {
        transform: translateY(8px) scale(0.96);
      }
    }

    :global(.more-button:active),
    .more-menu a:active,
    .more-menu :global(button:active) {
      scale: 0.97;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .more-menu {
      transition-duration: 0.1s;
    }
  }

  .more-menu ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .more-menu a,
  .more-menu :global(button) {
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    align-items: center;
    gap: 0.35rem;
    inline-size: 100%;
    min-block-size: 44px;
    border: 0;
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: transparent;
    padding: 0 0.75rem;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 14px;
    text-align: start;
    text-decoration: none;
    transition:
      background-color 130ms var(--ease-out),
      color 130ms var(--ease-out),
      scale 130ms var(--ease-out);
  }

  .more-menu a:hover,
  .more-menu :global(button:hover) {
    background: var(--secondary);
  }

  .more-menu a:focus-visible,
  .more-menu :global(button:focus-visible) {
    outline: none;
    box-shadow:
      inset 0 0 0 2px var(--primary),
      0 0 0 2px var(--ring);
  }

  .more-menu nav a {
    font-weight: 600;
  }

  .more-menu a[aria-current="page"] {
    background: var(--accent-soft);
    color: var(--accent-text);
    box-shadow: inset 3px 0 0 var(--primary);
  }

  .more-menu a[aria-current="page"]::after {
    content: none;
  }

  .more-actions {
    display: grid;
    gap: 2px;
    margin-block-start: 0.375rem;
    border-block-start: 1px solid var(--line);
    padding-block-start: 0.375rem;
  }

  .more-actions a {
    color: var(--accent-text);
    font-weight: 560;
  }

  @media (forced-colors: active) {
    :global(.more-button.active),
    .more-menu a[aria-current="page"] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
