<script lang="ts">
  import { tr } from "../lib/i18n";
  import { onMount, untrack } from "svelte";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import SyncHistoryChanges from "./SyncHistoryChanges.svelte";

  let { steps, compare, previewed }: {
    steps: ReturnType<SyncSession["historyTimeline"]>;
    compare: SyncSession["compareHistory"];
    previewed?: number;
  } = $props();

  const uid = $props.id();
  const initial = untrack(() => {
    const current = steps.find((step) => step.current)?.position ?? 0;
    if (previewed !== undefined && previewed !== current) {
      return [Math.min(previewed, current), Math.max(previewed, current)] as const;
    }
    return current ? [current - 1, current] as const : [0, 1] as const;
  });
  let first = $state(initial[0]);
  let second = $state(initial[1]);
  let heading = $state<HTMLHeadingElement>();
  const changes = $derived(first === second ? undefined : compare(first, second));

  onMount(() => heading?.focus());
</script>

{#snippet options()}
  {#each steps as step (step.position)}
    <option value={step.position}>{tr(step.current ? "app.hist.optionCurrent" : "app.hist.option", { position: step.position, label: step.label || tr("app.hist.start") })}</option>
  {/each}
{/snippet}

<section aria-labelledby={`${uid}-heading`}>
  <h3 id={`${uid}-heading`} tabindex="-1" bind:this={heading}>{tr("app.hist.compare")}</h3>
  <div class="pickers">
    <label>{tr("app.hist.first")} <select bind:value={first}>{@render options()}</select></label>
    <label>{tr("app.hist.second")} <select bind:value={second}>{@render options()}</select></label>
  </div>
  {#if changes}
    {#if changes.length}<p role="status">{tr("app.hist.between", { count: changes.length })}</p>{/if}
    <SyncHistoryChanges {changes} firstLabel={tr("app.hist.step", { position: first })} secondLabel={tr("app.hist.step", { position: second })}
      empty={tr("app.hist.sameSteps")} />
  {:else}
    <p role="status">{tr("app.hist.chooseTwo")}</p>
  {/if}
</section>

<style>
  section { min-inline-size: 0; }
  h3 { margin: 0; font-size: 16px; }
  p { color: var(--muted); font-size: 13px; }
  .pickers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 215px), 1fr)); gap: 8px; margin-block: 10px; }
  label { display: grid; gap: 4px; min-inline-size: 0; font-size: 13px; font-weight: 650; }
  select { min-block-size: 44px; inline-size: 100%; padding-inline: 8px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
</style>
