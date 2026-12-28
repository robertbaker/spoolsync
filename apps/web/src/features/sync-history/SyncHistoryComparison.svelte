<script lang="ts">
  import {
    filterSyncHistoryChanges,
    type SyncHistoryFilter,
    type SyncSession,
  } from "@spoolsync/core/workflow";
  import { onMount, untrack } from "svelte";

  import ToggleButton from "../../components/ToggleButton.svelte";
  import { tr } from "../../i18n";
  import PreviewSearch from "../apply/PreviewSearch.svelte";
  import SyncHistoryChanges from "./SyncHistoryChanges.svelte";

  let {
    steps,
    compare,
    previewed,
  }: {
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
    return current ? ([current - 1, current] as const) : ([0, 1] as const);
  });
  let first = $state(initial[0]);
  let second = $state(initial[1]);
  let heading = $state<HTMLHeadingElement>();
  let search = $state("");
  let filter = $state<SyncHistoryFilter>("all");
  const changes = $derived(first === second ? undefined : compare(first, second));
  const visible = $derived(changes ? filterSyncHistoryChanges(changes, search, filter) : []);
  const filtered = $derived(Boolean(search.trim()) || filter !== "all");
  const filters = [
    { value: "all", label: "app.hist.filterAll" },
    { value: "match", label: "app.hist.filterMatches" },
    { value: "field", label: "app.hist.filterFields" },
  ] as const;

  onMount(() => heading?.focus());
</script>

{#snippet options()}
  {#each steps as step (step.position)}
    <option value={step.position}>
      {tr(step.current ? "app.hist.optionCurrent" : "app.hist.option", {
        position: step.position,
        label: step.label || tr("app.hist.start"),
      })}
    </option>
  {/each}
{/snippet}

<section aria-labelledby={`${uid}-heading`}>
  <h3 id={`${uid}-heading`} tabindex="-1" bind:this={heading}>{tr("app.hist.compare")}</h3>
  <div class="pickers">
    <label>
      {tr("app.hist.first")}
      <select bind:value={first}>
        {@render options()}
      </select>
    </label>
    <label>
      {tr("app.hist.second")}
      <select bind:value={second}>
        {@render options()}
      </select>
    </label>
  </div>
  {#if changes}
    {#if changes.length}
      <div class="filters">
        <PreviewSearch
          label={tr("app.hist.search")}
          value={search}
          onSearch={(value) => (search = value)}
        />
        <div class="button-row" role="group" aria-label={tr("app.hist.filter")}>
          {#each filters as choice (choice.value)}
            <ToggleButton
              label={tr(choice.label)}
              pressed={filter === choice.value}
              onclick={() => (filter = choice.value)}
            />
          {/each}
        </div>
      </div>
      {#if visible.length}
        <p role="status">
          {filtered
            ? tr("app.hist.matchCount", { count: visible.length, total: changes.length })
            : tr("app.hist.between", { count: changes.length })}
        </p>
      {/if}
    {/if}
    <SyncHistoryChanges
      changes={visible}
      firstLabel={tr("app.hist.step", { position: first })}
      secondLabel={tr("app.hist.step", { position: second })}
      empty={tr(changes.length ? "app.hist.noMatches" : "app.hist.sameSteps")}
    />
  {:else}
    <p role="status">{tr("app.hist.chooseTwo")}</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 0.75rem;
    min-inline-size: 0;
  }
  h3 {
    margin: 0;
    color: var(--ink);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  .pickers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 215px), 1fr));
    gap: 0.625rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  .filters {
    display: grid;
    gap: 0.625rem;
  }
  .button-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  label {
    display: grid;
    gap: 0.3rem;
    min-inline-size: 0;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 640;
  }
  select {
    min-block-size: 2.75rem;
    inline-size: 100%;
    padding-block: 0.45rem;
    padding-inline-start: 0.7rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background-color: var(--paper);
    color: var(--ink);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  @media (prefers-reduced-motion: reduce) {
    select {
      transition: none;
    }
  }
</style>
