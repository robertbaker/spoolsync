<script lang="ts">
  import { onMount, tick } from "svelte";
  import { HEALTH_ISSUES, type HealthCorrection } from "@spoolsync/core/workflow";
  import { CONNECTION_CHANGED } from "~/scripts/connections/events";
  import { INVENTORIES_CHANGED_EVENT } from "~/scripts/load/state";
  import type { SyncSession } from "~/scripts/sync/session";

  import ApplyScreen from "./components/ApplyScreen.svelte";
  import InventoryScreen from "./components/InventoryScreen.svelte";
  import LoadScreen from "./components/LoadScreen.svelte";
  import ReviewScreen from "./components/ReviewScreen.svelte";
  import SettingsScreen from "./components/SettingsScreen.svelte";
  import ToolsScreen from "./components/ToolsScreen.svelte";
  import WorkspaceIcon from "./components/WorkspaceIcon.svelte";
  import { HealthBatch, healthFixOptions, type HistoryDirection } from "./lib/health-batch";
  import { createSyncSession } from "./lib/sync-session";

  const destinations = [
    { id: "inventory", label: "Inventory", icon: "inventory" },
    { id: "review", label: "Sync", icon: "sync" },
    { id: "tools", label: "Health", icon: "health" },
    { id: "settings", label: "Settings", icon: "settings" },
  ] as const;
  type Route = (typeof destinations)[number]["id"] | "load" | "apply";

  let route = $state<Route>("inventory");
  let session = $state.raw<SyncSession | null>(null);
  let inventoryRevision = $state(0);
  let batch = new HealthBatch();
  let healthBatch = $state.raw(batch.snapshot);
  let params = $state.raw(new URLSearchParams());
  let content = $state<HTMLElement>();
  const healthPreview = $derived(params.get("from") === "health");
  const inventories = $derived.by(() => {
    void inventoryRevision;
    return session ? [...session.loaded.values()] : [];
  });
  const correctionOptions = $derived(healthFixOptions(inventories));
  const section = $derived(
    route === "load" ? "inventory" : route === "apply" ? (healthPreview ? "tools" : "review") : route,
  );
  const title = $derived(
    route === "load" ? "Add sources" : destinations.find((item) => item.id === section)?.label,
  );
  const issue = $derived(HEALTH_ISSUES.find((key) => key === params.get("issue")));
  const targetSpool = $derived(params.get("spool"));

  function setRoute(next: Route, spool: string | null = null): void {
    const query = spool ? `?${new URLSearchParams({ spool })}` : "";
    location.hash = `/${next}${query}`;
  }

  function readRoute(): void {
    const [name, query] = location.hash.slice(2).split(/\?(.*)/s);
    const requested = name === "load" || name === "apply" || destinations.some((item) => item.id === name)
      ? name as Route
      : "inventory";

    const search = new URLSearchParams(query);
    const fromHealth = search.get("from") === "health";
    if (requested === "apply" && (!session?.loaded.size || (fromHealth && !healthBatch.fixes.length && !healthBatch.canRedo && !healthBatch.canUndo))) {
      route = fromHealth ? "tools" : "load";
      params = new URLSearchParams();
      history.replaceState(null, "", `${location.pathname}${location.search}#/${route}`);
      return;
    }
    route = requested;
    params = search;
  }

  function refreshSession(): void {
    session = createSyncSession();
    batch = new HealthBatch();
    healthBatch = batch.snapshot;
    readRoute();
  }

  function stageHealthCorrection(correction: HealthCorrection, editingId: number | null): boolean {
    if (!batch.stage(correction, editingId)) return false;
    healthBatch = batch.snapshot;
    return true;
  }

  function removeHealthCorrection(id: number): void {
    batch.remove(id);
    healthBatch = batch.snapshot;
  }

  function restoreHealthBatch(direction: HistoryDirection) {
    batch.restore(direction);
    healthBatch = batch.snapshot;
    return healthBatch.fixes;
  }

  function refreshInventory(appliedSession: SyncSession): void {
    if (session !== appliedSession) return;
    inventoryRevision++;
    batch.reconcile([...appliedSession.loaded.values()]);
    healthBatch = batch.snapshot;
  }

  function previewHealthBatch(): void {
    location.hash = "/apply?from=health";
  }

  async function navigate(): Promise<void> {
    readRoute();
    await tick();
    const heading = content?.querySelector("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  onMount(() => {
    refreshSession();
    addEventListener("hashchange", navigate);
    document.addEventListener(INVENTORIES_CHANGED_EVENT, refreshSession);
    document.addEventListener(CONNECTION_CHANGED, refreshSession);
    return () => {
      removeEventListener("hashchange", navigate);
      document.removeEventListener(INVENTORIES_CHANGED_EVENT, refreshSession);
      document.removeEventListener(CONNECTION_CHANGED, refreshSession);
    };
  });
</script>

{#snippet navigation(mobile: boolean)}
  <nav class={mobile ? "mobile-nav" : "rail-nav"} aria-label="Main">
    {#each destinations as item (item.id)}
      <a href={`#/${item.id}`} aria-current={section === item.id ? "page" : undefined}>
        <WorkspaceIcon name={item.icon} size={mobile ? 18 : 22} /><span>{item.label}</span>
      </a>
    {/each}
  </nav>
{/snippet}

<div class="app-shell">
  <aside class="rail" aria-label="Application">
    <a class="brand" href="#/inventory" aria-label="SpoolSync inventory">
      <img src="./logo-mark.svg" alt="" width="32" height="32" />
      <span>SpoolSync</span>
    </a>
    {@render navigation(false)}
    <div class="rail-footer">Data stays in this tab</div>
  </aside>

  <main class="workspace">
    <header class="app-topbar">
      <a class="mobile-brand" href="#/inventory"><img src="./logo-mark.svg" alt="" width="25" height="25" />SpoolSync</a>
      <div class="breadcrumb"><span>Workspace</span><span aria-hidden="true">/</span><strong>{title}</strong></div>
      {@render navigation(true)}
    </header>

    <div class="screen" bind:this={content}>
      {#if route === "inventory"}
        <InventoryScreen {inventories} {issue} />
      {:else if route === "load"}
        <LoadScreen />
      {:else if route === "review" && session}
        {#key targetSpool}
          <ReviewScreen
            {session}
            {targetSpool}
            onBack={() => setRoute("load")}
            onContinue={() => setRoute("apply", targetSpool)}
          />
        {/key}
      {:else if route === "apply" && session}
        {#key session}
          {#key healthPreview}
            <ApplyScreen
              {session}
              healthBatch={healthPreview ? healthBatch : null}
              correctionOptions={healthPreview ? correctionOptions : undefined}
              onStageHealthFix={stageHealthCorrection}
              onRemoveHealthFix={removeHealthCorrection}
              onRestoreHealthBatch={restoreHealthBatch}
              onBack={() => healthPreview ? setRoute("tools") : setRoute("review", targetSpool)}
              onInventoryRefresh={refreshInventory}
            />
          {/key}
        {/key}
      {:else if route === "tools"}
        {#key session}
          <ToolsScreen
            {inventories}
            {healthBatch}
            {correctionOptions}
            onStage={stageHealthCorrection}
            onRemove={removeHealthCorrection}
            onRestore={restoreHealthBatch}
            onPreview={previewHealthBatch}
          />
        {/key}
      {:else if route === "settings"}
        <SettingsScreen />
      {/if}
    </div>
  </main>
</div>
