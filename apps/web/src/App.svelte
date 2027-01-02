<script lang="ts">
  import type { CommonSpool } from "@spoolsync/core/core/model";
  import { HEALTH_ISSUES, type HealthCorrection } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import {
    HealthBatch,
    healthFixOptions,
    reviewCounts,
    type HistoryDirection,
  } from "@spoolsync/core/workflow";
  import { onMount, tick } from "svelte";

  import ApplyScreen from "./features/apply/ApplyScreen.svelte";
  import { assistantChat } from "./features/assistant/assistant-chat.svelte";
  import AssistantLauncher from "./features/assistant/AssistantLauncher.svelte";
  import AssistantTopbarButton from "./features/assistant/AssistantTopbarButton.svelte";
  import { healthDraftScope, readHealthDraft, saveHealthDraft } from "./features/health/drafts";
  import SpoolHealthFixes from "./features/health/SpoolHealthFixes.svelte";
  import ToolsScreen from "./features/health/ToolsScreen.svelte";
  import InventoryScreen from "./features/inventory/InventoryScreen.svelte";
  import { createSyncSession } from "./features/review/create-sync-session";
  import ReviewScreen from "./features/review/ReviewScreen.svelte";
  import {
    autoOpenSetup,
    openPalette,
    openSetup,
    openShortcuts,
    sidebarCollapsed,
    startTour,
    toggleSidebar,
  } from "./features/shell/shell-state.svelte";
  import ShellMoreMenu from "./features/shell/ShellMoreMenu.svelte";
  import ShellOverlays from "./features/shell/ShellOverlays.svelte";
  import ShellRailActions from "./features/shell/ShellRailActions.svelte";
  import WorkspaceIcon from "./features/shell/WorkspaceIcon.svelte";
  import { CONNECTION_CHANGED } from "./features/sources/connection-events";
  import { INVENTORIES_CHANGED_EVENT } from "./features/sources/load-state";
  import LoadScreen from "./features/sources/LoadScreen.svelte";
  import { tr } from "./i18n";

  const destinations = [
    { id: "inventory", icon: "inventory" },
    { id: "insights", icon: "insights" },
    { id: "review", icon: "sync" },
    { id: "tools", icon: "health" },
    { id: "workshop", icon: "workshop" },
    { id: "organize", icon: "organize" },
    { id: "share", icon: "share" },
    { id: "settings", icon: "settings" },
  ] as const;
  type Route = (typeof destinations)[number]["id"] | "load" | "apply";
  /** The phone bar holds four destinations and "More"; eight would not fit at 360px. */
  const mobilePrimary = new Set<Route>(["inventory", "review", "tools", "settings"]);
  /** Labels follow the chosen language. */
  const navItems = $derived(
    destinations.map((item) => ({ ...item, label: tr(`app.nav.${item.id}`) })),
  );
  const mobileOverflow = $derived(navItems.filter((item) => !mobilePrimary.has(item.id)));

  let route = $state<Route>("inventory");
  let session = $state.raw<SyncSession | null>(null);
  let inventoryRevision = $state(0);
  /** Bumped when the assistant changes a setting, so the open screen reads it again. */
  let settingsRevision = $state(0);
  let batch = new HealthBatch();
  let healthBatch = $state.raw(batch.snapshot);
  let draftScope = $state("");
  let healthExcluded = $state.raw<ReadonlySet<string>>(new Set());
  let draftSaved = $state(true);
  let params = $state.raw(new URLSearchParams());
  let content = $state<HTMLElement>();
  const healthPreview = $derived(params.get("from") === "health");
  const inventories = $derived.by(() => {
    void inventoryRevision;
    return session ? [...session.loaded.values()] : [];
  });
  const totalSpools = $derived(
    inventories.reduce((total, inventory) => total + inventory.spools.length, 0),
  );
  const reviewPendingCount = $derived.by(() => {
    void inventoryRevision;
    if (!session || session.loaded.size < 2) return 0;
    const counts = reviewCounts(session);
    return counts.suggestionCount + counts.conflictCount;
  });
  const collapsed = $derived(sidebarCollapsed());
  const stagedFixCount = $derived(healthBatch.fixes.length);
  const correctionOptions = $derived(healthFixOptions(inventories));

  function navBadgeCount(id: Route): number {
    if (id === "inventory") return totalSpools;
    if (id === "review") return reviewPendingCount;
    if (id === "tools") return stagedFixCount;
    return 0;
  }
  const section = $derived(
    route === "load"
      ? "inventory"
      : route === "apply"
        ? healthPreview
          ? "tools"
          : "review"
        : route,
  );
  const title = $derived(
    route === "load" ? tr("app.page.load") : navItems.find((item) => item.id === section)?.label,
  );
  const pageTitle = $derived(
    route === "apply"
      ? healthPreview
        ? tr("app.page.healthPreview")
        : tr("app.page.apply")
      : (title ?? tr("app.nav.inventory")),
  );
  const issue = $derived(HEALTH_ISSUES.find((key) => key === params.get("issue")));
  const targetSpool = $derived(params.get("spool"));

  $effect(() => {
    document.title = `${pageTitle} · SpoolSync`;
  });

  function setRoute(next: Route, spool: string | null = null): void {
    const query = spool ? `?${new URLSearchParams({ spool })}` : "";
    location.hash = `/${next}${query}`;
  }

  function readRoute(): void {
    const [name, query] = location.hash.slice(2).split(/\?(.*)/s);
    const requested =
      name === "load" || name === "apply" || destinations.some((item) => item.id === name)
        ? (name as Route)
        : "inventory";

    const search = new URLSearchParams(query);
    const fromHealth = search.get("from") === "health";
    if (
      requested === "apply" &&
      (!session?.loaded.size ||
        (fromHealth && !healthBatch.fixes.length && !healthBatch.canRedo && !healthBatch.canUndo))
    ) {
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
    const scope = healthDraftScope(session.loaded.values());
    if (draftScope !== scope) {
      const draft = readHealthDraft(scope);
      draftScope = scope;
      batch = new HealthBatch(draft?.batch);
      healthBatch = batch.snapshot;
      healthExcluded = new Set(draft?.excluded);
      draftSaved = true;
    }
    readRoute();
  }

  function persistHealthDraft(): void {
    draftSaved = saveHealthDraft(draftScope, batch.state, healthExcluded);
  }

  function stageHealthCorrection(correction: HealthCorrection, editingId: number | null): boolean {
    if (!batch.stage(correction, editingId)) return false;
    healthBatch = batch.snapshot;
    persistHealthDraft();
    return true;
  }

  function removeHealthCorrection(id: number): void {
    batch.remove(id);
    healthBatch = batch.snapshot;
    persistHealthDraft();
  }

  function restoreHealthBatch(direction: HistoryDirection) {
    batch.restore(direction);
    healthBatch = batch.snapshot;
    persistHealthDraft();
    return healthBatch.fixes;
  }

  function refreshInventory(appliedSession: SyncSession): void {
    if (session !== appliedSession) {
      refreshSession();
      return;
    }
    inventoryRevision++;
    draftScope = healthDraftScope(appliedSession.loaded.values());
    batch.reconcile([...appliedSession.loaded.values()]);
    healthBatch = batch.snapshot;
    persistHealthDraft();
  }

  function previewHealthBatch(): void {
    location.hash = "/apply?from=health";
  }

  let headingObserver: MutationObserver | null = null;
  let navigationRevision = 0;

  function focusRouteHeading(): boolean {
    const heading = content?.querySelector<HTMLElement>("h1");
    if (!heading) return false;
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    return true;
  }

  async function navigate(): Promise<void> {
    const revision = ++navigationRevision;
    headingObserver?.disconnect();
    headingObserver = null;

    const updateDom = async () => {
      readRoute();
      await tick();
    };

    const canTransition =
      typeof document.startViewTransition === "function" &&
      matchMedia("(prefers-reduced-motion: no-preference)").matches;

    if (canTransition) {
      const transition = document.startViewTransition(updateDom);
      await transition.updateCallbackDone;
    } else {
      await updateDom();
    }

    if (revision !== navigationRevision) return;
    window.scrollTo(0, 0);
    if (focusRouteHeading() || !content) return;
    headingObserver = new MutationObserver(() => {
      if (revision !== navigationRevision || !focusRouteHeading()) return;
      headingObserver?.disconnect();
      headingObserver = null;
    });
    headingObserver.observe(content, { childList: true, subtree: true });
  }

  onMount(() => {
    refreshSession();
    autoOpenSetup(inventories.length);
    assistantChat.bindRuntime(() => ({
      route,
      session,
      inventories,
      stagedFixCount: healthBatch.fixes.length,
      stageHealthCorrection,
      onSyncChanged: () => inventoryRevision++,
      onSettingsChanged: () => {
        assistantChat.refreshSettings();
        settingsRevision++;
      },
      navigate: (hash) => {
        location.hash = hash;
      },
      openOverlay: (overlay, query) => {
        if (overlay === "palette") openPalette(query);
        else if (overlay === "shortcuts") openShortcuts();
        else if (overlay === "setup") openSetup();
        else if (overlay === "tour") startTour();
      },
    }));
    addEventListener("hashchange", navigate);
    document.addEventListener(INVENTORIES_CHANGED_EVENT, refreshSession);
    document.addEventListener(CONNECTION_CHANGED, refreshSession);
    return () => {
      navigationRevision += 1;
      headingObserver?.disconnect();
      headingObserver = null;
      removeEventListener("hashchange", navigate);
      document.removeEventListener(INVENTORIES_CHANGED_EVENT, refreshSession);
      document.removeEventListener(CONNECTION_CHANGED, refreshSession);
    };
  });
</script>

{#snippet screenLoading()}
  <p class="notice" role="status">{tr("app.shell.screenLoading")}</p>
{/snippet}

{#snippet screenLoadFailed()}
  <section class="notice" role="alert">
    <h1>{tr("app.shell.screenLoadFailed")}</h1>
    <button type="button" class="button" onclick={() => location.reload()}>
      {tr("app.set.reload")}
    </button>
  </section>
{/snippet}

{#snippet navigation(mobile: boolean)}
  <nav
    id={mobile ? undefined : "rail-nav"}
    class={mobile ? "mobile-bottom-nav" : "rail-nav"}
    aria-label={tr("app.nav.label")}
  >
    {#if mobile}
      <ul>
        {#each navItems.filter((item) => mobilePrimary.has(item.id)) as item (item.id)}
          {@const badge = navBadgeCount(item.id)}
          {@const showsCount = badge > 0}
          {@const badgeId = `mobile-${item.id}-count`}
          <li>
            <a
              href={`#/${item.id}`}
              data-tour={`nav-${item.id}`}
              aria-current={section === item.id ? "page" : undefined}
              aria-label={showsCount ? item.label : undefined}
              aria-describedby={showsCount ? badgeId : undefined}
            >
              <WorkspaceIcon name={item.icon} size={22} />
              <span>{item.label}</span>
              {#if showsCount}
                <span class="mobile-nav-badge" id={badgeId}>
                  {badge}{#if item.id === "inventory"}
                    <span class="visually-hidden">{tr("app.nav.loaded")}</span>
                  {/if}
                </span>
              {/if}
            </a>
          </li>
        {/each}
        <li><ShellMoreMenu items={mobileOverflow} {section} /></li>
      </ul>
    {:else}
      {#each navItems as item (item.id)}
        {@const badge = navBadgeCount(item.id)}
        {@const showsCount = badge > 0}
        {@const badgeId = `desktop-${item.id}-count`}
        <a
          href={`#/${item.id}`}
          data-tour={`nav-${item.id}`}
          aria-current={section === item.id ? "page" : undefined}
          aria-label={item.label}
          aria-describedby={showsCount ? badgeId : undefined}
          title={item.label}
        >
          <WorkspaceIcon name={item.icon} size={22} />
          <span class="nav-label">{item.label}</span>
          {#if showsCount}
            <span class="nav-badge" id={badgeId}>
              {badge}{#if item.id === "inventory"}
                <span class="visually-hidden">{tr("app.nav.loaded")}</span>
              {/if}
            </span>
          {/if}
        </a>
      {/each}
    {/if}
  </nav>
{/snippet}

<div class="app-shell" data-sidebar={collapsed ? "collapsed" : "expanded"}>
  <a
    class="skip-link visually-hidden"
    href="#main-content"
    onclick={(event) => {
      event.preventDefault();
      if (!focusRouteHeading()) {
        const main = document.getElementById("main-content");
        main?.setAttribute("tabindex", "-1");
        main?.focus();
      }
    }}
  >
    {tr("app.shell.skip")}
  </a>
  <aside class="rail" aria-label={tr("app.shell.application")}>
    <div class="rail-head">
      <a class="brand" href="#/inventory" aria-label={tr("app.shell.brand")}>
        <img src="./logo-mark.svg" alt="" width="30" height="30" />
        <span class="brand-text">Spool<span class="brand-accent">Sync</span></span>
      </a>
      <button
        type="button"
        class="rail-toggle"
        aria-expanded={!collapsed}
        aria-controls="rail-nav"
        aria-label={collapsed ? tr("app.shell.expand") : tr("app.shell.collapse")}
        title={collapsed ? tr("app.shell.expand") : tr("app.shell.collapse")}
        onclick={toggleSidebar}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M9 4v16" />
          <path class="rail-toggle-chevron" d="m15 9-3 3 3 3" />
        </svg>
      </button>
    </div>
    {@render navigation(false)}
    <div class="rail-footer">
      <ShellRailActions />
      {tr("app.shell.localOnly")}
    </div>
  </aside>

  <main class="workspace">
    <header class="app-topbar">
      <a class="mobile-brand" href="#/inventory">
        <img src="./logo-mark.svg" alt="" width="24" height="24" /><span>
          Spool<span class="brand-accent">Sync</span>
        </span>
      </a>
      <div class="breadcrumb">
        <span>{tr("app.shell.workspace")}</span>
        <span aria-hidden="true">/</span>
        {#if route === "apply"}
          <span>{title}</span>
          <span aria-hidden="true">/</span>
          <strong>{pageTitle}</strong>
        {:else}
          <strong>{title}</strong>
        {/if}
      </div>
      <div class="topbar-status">
        {#if inventories.length > 0}
          <a class="topbar-pill" href="#/load" data-tour="sources">
            <span class="topbar-dot" aria-hidden="true"></span>
            {tr("app.shell.sources", { sources: inventories.length, spools: totalSpools })}
          </a>
        {:else}
          <a class="topbar-pill muted" href="#/load" data-tour="sources">
            {tr("app.shell.noSources")}
          </a>
        {/if}
        <AssistantTopbarButton />
      </div>
    </header>

    <div class="screen" id="main-content" bind:this={content}>
      {#if
        !draftSaved &&
        (route === "inventory" || route === "tools" || (route === "apply" && healthPreview))
      }
        <p class="notice" role="status">{tr("app.shell.draftUnsaved")}</p>
      {/if}
      {#key settingsRevision}
        {#if route === "inventory"}
          <InventoryScreen
            {inventories}
            {session}
            {issue}
            {params}
            stagedFixCount={healthBatch.fixes.length}
          >
            {#snippet recordFixes(spool: CommonSpool)}
              <SpoolHealthFixes
                {spool}
                {correctionOptions}
                fixes={healthBatch.fixes}
                onStage={(correction) => stageHealthCorrection(correction, null)}
              />
            {/snippet}
          </InventoryScreen>
        {:else if route === "load"}
          <LoadScreen />
        {:else if route === "review" && session}
          {#key targetSpool}
            <ReviewScreen
              {session}
              {targetSpool}
              onBack={() => setRoute("load")}
              onContinue={() => setRoute("apply", targetSpool)}
              onDecisionsChange={() => inventoryRevision++}
            />
          {/key}
        {:else if route === "apply" && session}
          {#key session}
            {#key healthPreview}
              <ApplyScreen
                {session}
                {inventoryRevision}
                healthBatch={healthPreview ? healthBatch : null}
                {draftScope}
                legacyHealthExcluded={healthExcluded}
                correctionOptions={healthPreview ? correctionOptions : undefined}
                onStageHealthFix={stageHealthCorrection}
                onRemoveHealthFix={removeHealthCorrection}
                onRestoreHealthBatch={restoreHealthBatch}
                onBack={() => (healthPreview ? setRoute("tools") : setRoute("review", targetSpool))}
                onInventoryRefresh={refreshInventory}
              />
            {/key}
          {/key}
        {:else if route === "tools"}
          {#key session}
            <ToolsScreen
              {inventories}
              {healthBatch}
              {draftScope}
              {correctionOptions}
              onStage={stageHealthCorrection}
              onRemove={removeHealthCorrection}
              onRestore={restoreHealthBatch}
              onPreview={previewHealthBatch}
            />
          {/key}
        {:else if route === "insights"}
          {#await import("./features/insights/InsightsScreen.svelte")}
            {@render screenLoading()}
          {:then { default: InsightsScreen }}
            <InsightsScreen {inventories} />
          {:catch}
            {@render screenLoadFailed()}
          {/await}
        {:else if route === "workshop"}
          {#await import("./features/workshop/WorkshopScreen.svelte")}
            {@render screenLoading()}
          {:then { default: WorkshopScreen }}
            <WorkshopScreen {inventories} {session} initialSpool={targetSpool} />
          {:catch}
            {@render screenLoadFailed()}
          {/await}
        {:else if route === "organize"}
          {#await import("./features/organize/OrganizeScreen.svelte")}
            {@render screenLoading()}
          {:then { default: OrganizeScreen }}
            <OrganizeScreen {inventories} {session} onInventoryRefresh={refreshInventory} />
          {:catch}
            {@render screenLoadFailed()}
          {/await}
        {:else if route === "share"}
          {#await import("./features/share/ShareScreen.svelte")}
            {@render screenLoading()}
          {:then { default: ShareScreen }}
            <ShareScreen {inventories} {params} />
          {:catch}
            {@render screenLoadFailed()}
          {/await}
        {:else if route === "settings"}
          {#await import("./features/settings/SettingsScreen.svelte")}
            {@render screenLoading()}
          {:then { default: SettingsScreen }}
            <SettingsScreen {session} onInventoryRefresh={refreshInventory} />
          {:catch}
            {@render screenLoadFailed()}
          {/await}
        {/if}
      {/key}
    </div>
  </main>
  {@render navigation(true)}
  <ShellOverlays
    destinations={navItems}
    current={route === "load" ? "load" : section}
    {inventories}
    onRedraw={() => settingsRevision++}
  />
  <AssistantLauncher />
</div>
