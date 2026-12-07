<script lang="ts">
  import { onMount } from "svelte";

  import ApplyScreen from "./components/ApplyScreen.svelte";
  import LoadScreen from "./components/LoadScreen.svelte";
  import ReviewScreen from "./components/ReviewScreen.svelte";
import SettingsScreen from "./components/SettingsScreen.svelte";
import ToolsScreen from "./components/ToolsScreen.svelte";

type Route = "load" | "review" | "apply" | "tools" | "settings";

let route = $state<Route>("load");
const stepIndex = $derived(["load", "review", "apply"].indexOf(route));
const isWorkflow = $derived(stepIndex >= 0);

const steps: Array<{ id: Route; label: string }> = [
    { id: "load", label: "Load" },
    { id: "review", label: "Review" },
    { id: "apply", label: "Apply" },
  ];

  function readRoute(): void {
  const routeName = location.hash.slice(2).split(/[/?#]/, 1)[0];
  route = routeName === "review" || routeName === "apply" || routeName === "tools" || routeName === "settings" ? routeName : "load";
  }

function go(next: Route): void {
    location.hash = `/${next}`;
  }

  onMount(() => {
    readRoute();
    addEventListener("hashchange", readRoute);
    return () => removeEventListener("hashchange", readRoute);
  });
</script>

<div class="app-shell">
  <aside class="rail" aria-label="Application">
    <a class="brand" href="#/load" aria-label="SpoolSync inventory">
      <img src="./logo-mark.svg" alt="" width="27" height="27" />
      <span>SpoolSync</span>
    </a>
    <nav class="rail-nav" aria-label="Main">
      <a href="#/load" aria-current={isWorkflow ? "page" : undefined}>
        <span class="nav-mark" aria-hidden="true">▤</span><span>Inventory</span>
      </a>
      <a href="#/tools" aria-current={route === "tools" ? "page" : undefined}><span class="nav-mark" aria-hidden="true">⌘</span><span>Tools</span></a>
      <a href="#/settings" aria-current={route === "settings" ? "page" : undefined}><span class="nav-mark" aria-hidden="true">⚙</span><span>Settings</span></a>
    </nav>
    <div class="rail-footer">
      <span>Inventory stays in this browser tab.</span>
    </div>
  </aside>

  <main class="workspace">
    <header class="app-topbar">
      <div class="mobile-brand"><img src="./logo-mark.svg" alt="" width="25" height="25" /><strong>SpoolSync</strong></div>
      {#if isWorkflow}
        <nav class="stepper" aria-label="Inventory workflow">
          {#each steps as item, index}
            <button class:current={route === item.id} class:complete={stepIndex > index} type="button" onclick={() => go(item.id)} aria-current={route === item.id ? "step" : undefined}>
              <span class="step-number">{stepIndex > index ? "✓" : index + 1}</span>
              <span>{item.label}</span>
            </button>
            {#if index < steps.length - 1}<span class="step-rule" aria-hidden="true"></span>{/if}
          {/each}
        </nav>
      {:else}
        <span class="utility-title" aria-hidden="true">{route === "tools" ? "Tools" : "Settings"}</span>
      {/if}
      <nav class="mobile-nav" aria-label="Main">
        <a href="#/load" aria-current={isWorkflow ? "page" : undefined}>Inventory</a>
        <a href="#/tools" aria-current={route === "tools" ? "page" : undefined}>Tools</a>
        <a href="#/settings" aria-current={route === "settings" ? "page" : undefined}>Settings</a>
      </nav>
    </header>

    <div class="screen">
      {#if route === "load"}
        <LoadScreen />
      {:else if route === "review"}
        <ReviewScreen onBack={() => go("load")} onContinue={() => go("apply")} />
      {:else if route === "apply"}
        <ApplyScreen onBack={() => go("review")} onLoad={() => go("load")} />
      {:else if route === "tools"}
        <ToolsScreen />
      {:else}
        <SettingsScreen />
      {/if}
    </div>
  </main>
</div>
