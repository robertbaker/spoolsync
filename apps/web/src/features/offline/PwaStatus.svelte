<script lang="ts">
  import {
    PwaController,
    type InstallPromptEvent,
  } from "@spoolsync/web-shared/features/offline/install-controller";
  import { onMount } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { APP_VERSION, takeUpdateNotice } from "../settings/changelog";
  import { revealSection } from "../shell/reveal";
  import { pwaActions, shell } from "../shell/shell-state.svelte";
  import { registerServiceWorker, shouldRegisterServiceWorker } from "./register";

  let updatedTo = $state<string | null>(null);

  onMount(() => {
    updatedTo = takeUpdateNotice(APP_VERSION);
    const standalone = () =>
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const controller = new PwaController(
      {
        showInstall: (visible) => (shell.installAvailable = visible),
        showOffline: (offline) => (shell.offline = offline),
        showUpdate: (visible) => (shell.updateWaiting = visible),
      },
      standalone,
    );
    pwaActions.install = () => void controller.install();
    pwaActions.update = () => void controller.applyUpdate();

    const beforeInstall = (event: Event) =>
      controller.beforeInstallPrompt(event as InstallPromptEvent);
    const installed = () => controller.installed();
    const online = () => controller.setOnline(true);
    const offline = () => controller.setOnline(false);
    addEventListener("beforeinstallprompt", beforeInstall);
    addEventListener("appinstalled", installed);
    addEventListener("online", online);
    addEventListener("offline", offline);
    controller.setOnline(navigator.onLine);

    if (
      shouldRegisterServiceWorker({
        production: import.meta.env.PROD,
        hostname: location.hostname,
        protocol: location.protocol,
        supported: "serviceWorker" in navigator,
      })
    )
      registerServiceWorker(controller, navigator.serviceWorker, () => location.reload());

    return () => {
      removeEventListener("beforeinstallprompt", beforeInstall);
      removeEventListener("appinstalled", installed);
      removeEventListener("online", online);
      removeEventListener("offline", offline);
    };
  });
</script>

<div class="pwa-status" role="status" aria-live="polite">
  {#if shell.offline}
    <p class="pwa-pill">{tr("app.pwa.offline")}</p>
  {/if}
  {#if updatedTo}
    <div class="pwa-pill pwa-update">
      <span>{tr("app.pwa.updated", { version: updatedTo })}</span>
      <ButtonRoot
        class="button"
        onclick={() => {
          updatedTo = null;
          revealSection("settings", "changelog-title");
        }}
      >
        {tr("app.pwa.whatsNew")}
      </ButtonRoot>
      <ButtonRoot class="button secondary" onclick={() => (updatedTo = null)}>
        {tr("app.common.close")}
      </ButtonRoot>
    </div>
  {/if}
  {#if shell.updateWaiting}
    <div class="pwa-pill pwa-update">
      <span>{tr("app.pwa.ready")}</span>
      <ButtonRoot class="button" onclick={() => pwaActions.update()}>
        {tr("app.pwa.reload")}
      </ButtonRoot>
    </div>
  {/if}
</div>

<style>
  .pwa-status {
    position: fixed;
    z-index: 50;
    inset-block-end: max(1rem, env(safe-area-inset-bottom, 0px));
    inset-inline-start: 1rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    max-inline-size: calc(100% - 2rem);
    pointer-events: none;
  }

  .pwa-pill {
    margin: 0;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    background: color-mix(in oklab, var(--surface-elevated) 94%, transparent);
    backdrop-filter: blur(12px) saturate(140%);
    padding: 0.4rem 0.9rem;
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 580;
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-md);
    pointer-events: auto;
  }

  @media (prefers-reduced-motion: no-preference) {
    .pwa-pill {
      animation: pwa-pill-in 0.22s var(--ease-out);
    }
  }

  @keyframes pwa-pill-in {
    from {
      opacity: 0;
      translate: 0 0.5rem;
      scale: 0.98;
    }
  }

  .pwa-update {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.7rem;
    border-color: color-mix(in oklab, var(--primary) 30%, var(--line-strong));
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    padding: 0.5rem 0.55rem 0.5rem 0.9rem;
    box-shadow: var(--shadow-lg);
  }

  .pwa-update :global(.button) {
    min-block-size: 34px;
    padding-inline: 0.75rem;
  }

  @media (min-width: 768px) and (max-width: 1023.98px) {
    .pwa-status {
      inset-inline-start: calc(var(--rail-collapsed, 4.5rem) + 1rem);
    }
  }

  @media (min-width: 1024px) {
    .pwa-status {
      inset-inline-start: calc(var(--rail-width, 15.5rem) + 1rem);
    }
  }

  @media (max-width: 767.98px) {
    .pwa-status {
      inset-block-end: calc(5.75rem + env(safe-area-inset-bottom, 0px));
    }
  }
</style>
