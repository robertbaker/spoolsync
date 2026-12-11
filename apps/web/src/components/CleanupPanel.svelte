<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";

  import { Collapsible } from "./starwind-primitives/collapsible";

  let { inventories }: { inventories: readonly LoadResult[] } = $props();
  let open = $state(false);
  // The rules and their view are fetched the first time the panel opens, not with the screen.
  let workbench = $state<Promise<typeof import("./CleanupWorkbench.svelte")> | null>(null);

  function load(): Promise<typeof import("./CleanupWorkbench.svelte")> {
    const loading = import("./CleanupWorkbench.svelte");
    // A failed download (offline, say) is tried again the next time the panel opens.
    loading.catch(() => {
      if (workbench === loading) workbench = null;
    });
    return loading;
  }

  $effect(() => {
    if (open && !workbench) workbench = load();
  });
</script>

<section class="section-block" aria-labelledby="cleanup-heading" data-spools={inventories.length}>
  <Collapsible.Root class="health-panel" bind:open>
    <h2 class="panel-heading" id="cleanup-heading">
      <Collapsible.Trigger class="health-panel-trigger">Clean up data</Collapsible.Trigger>
    </h2>
    <p class="panel-intro">Normalize brands, materials, notes and number formats, then accept the changes you want in the Sync plan.</p>
    <Collapsible.Panel>
      {#if workbench}
        {#await workbench}
          <p class="panel-loading" role="status">Loading cleanup rules…</p>
        {:then module}
          <module.default {inventories} />
        {:catch}
          <p class="panel-loading" role="alert">The cleanup tools could not be loaded. Close and open the panel to try again.</p>
        {/await}
      {/if}
    </Collapsible.Panel>
  </Collapsible.Root>
</section>

<style>
  :global(.health-panel) { border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); }
  .panel-heading { margin: 0; font-size: 17px; }
  :global(.health-panel-trigger) { display: flex; inline-size: 100%; align-items: center; justify-content: space-between; gap: 12px; border: 0; background: transparent; padding: 16px 20px 4px; color: var(--ink); cursor: pointer; font: inherit; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; text-align: start; }
  :global(.health-panel-trigger)::after { content: "+"; color: var(--accent-text); font-size: 20px; font-weight: 600; }
  :global(.health-panel-trigger[aria-expanded="true"])::after { content: "\2212"; }
  :global(.health-panel-trigger:hover) { color: var(--accent-text); }
  .panel-intro { margin: 0; padding: 0 20px 16px; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .panel-loading { margin: 0; padding: 0 20px 18px; color: var(--muted); font-size: 13px; }
  @media (max-width: 440px) { :global(.health-panel-trigger) { padding-inline: 14px; } .panel-intro, .panel-loading { padding-inline: 14px; } }
</style>
