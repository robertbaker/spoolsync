<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";

  let { inventories }: { inventories: readonly LoadResult[] } = $props();
  let open = $state(false);
  // The catalog matcher and its view are large, so they are fetched the first time the panel opens.
  let workbench = $state<Promise<typeof import("./ReferenceWorkbench.svelte")> | null>(null);

  function load(): Promise<typeof import("./ReferenceWorkbench.svelte")> {
    const loading = import("./ReferenceWorkbench.svelte");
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

<section class="section-block" aria-labelledby="reference-heading" data-spools={inventories.length}>
  <Collapsible.Root class="reference-panel" bind:open>
    <h2 class="panel-heading" id="reference-heading">
      <Collapsible.Trigger class="reference-panel-trigger">
        {tr("app.ref.title")}
      </Collapsible.Trigger>
    </h2>
    <p class="panel-intro">{tr("app.ref.intro")}</p>
    <Collapsible.Panel>
      {#if workbench}
        {#await workbench}
          <p class="panel-loading" role="status">{tr("app.ref.loading")}</p>
        {:then module}
          <module.default {inventories} />
        {:catch}
          <p class="panel-loading" role="alert">{tr("app.ref.loadFailed")}</p>
        {/await}
      {/if}
    </Collapsible.Panel>
  </Collapsible.Root>
</section>

<style>
  :global(.reference-panel) {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    background: var(--paper);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  :global(.reference-panel:hover) {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .panel-heading {
    margin: 0;
    font-size: 17px;
  }
  :global(.reference-panel-trigger) {
    display: flex;
    inline-size: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border: 0;
    border-radius: var(--radius-lg);
    background: transparent;
    padding: 16px 20px 4px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 17px;
    font-weight: 710;
    letter-spacing: -0.02em;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.reference-panel-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 20px;
    font-weight: 600;
    flex: none;
  }
  :global(.reference-panel-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.reference-panel-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.reference-panel-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .panel-intro {
    margin: 0;
    padding: 0 20px 16px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .panel-loading {
    margin: 0;
    padding: 0 20px 18px;
    color: var(--muted);
    font-size: 13px;
  }
  @media (max-width: 440px) {
    :global(.reference-panel-trigger) {
      padding-inline: 14px;
    }
    .panel-intro,
    .panel-loading {
      padding-inline: 14px;
    }
  }
</style>
