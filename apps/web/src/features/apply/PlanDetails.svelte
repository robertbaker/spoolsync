<script lang="ts">
  import { tr } from "../../i18n";
  import { tick, untrack } from "svelte";
  import type { PlannedChange } from "@spoolsync/core/core/compare";
  import { previewPlanSelection } from "@spoolsync/core/workflow";
  import { previewPlan } from "./plan-preview-data";
  import PreviewPager from "./PreviewPager.svelte";
  import PreviewSearch from "./PreviewSearch.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import ToggleButton from "../../components/ToggleButton.svelte";

  let { sourceLabel, changes, excluded, disabled, onSelection, startOpen = false }: {
    sourceLabel: string;
    changes: readonly PlannedChange[];
    excluded: ReadonlySet<string>;
    disabled: boolean;
    onSelection: (keys: readonly string[], include: boolean) => void;
    startOpen?: boolean;
  } = $props();

  const pageSize = 20;
  let open = $state(untrack(() => startOpen));
  let search = $state("");
  let includedOnly = $state(false);
  let includedToggle = $state<HTMLButtonElement>();
  let visibleCount = $state(pageSize);
  const activeSearch = $derived(includedOnly ? "" : search);
  const selection = $derived(previewPlanSelection(changes, activeSearch, excluded, includedOnly));
  const spools = $derived(previewPlan(selection.visible.slice(0, visibleCount), excluded));

  function searchSpools(value: string): void {
    search = value;
    visibleCount = pageSize;
  }

  async function selectItem(input: HTMLInputElement, key: string): Promise<void> {
    onSelection([key], input.checked);
    if (includedOnly && !input.checked) {
      await tick();
      if (!input.isConnected) includedToggle?.focus();
    }
  }
</script>

<Collapsible.Root class="plan-details" bind:open={open}>
  <Collapsible.Trigger class="plan-trigger">{tr("app.plan.view", { service: sourceLabel })}</Collapsible.Trigger>
  <Collapsible.Panel>
  <div class="plan-tools" class:only={includedOnly}>
    {#if !includedOnly}<PreviewSearch label={tr("app.plan.search", { service: sourceLabel })} value={search} onSearch={searchSpools} />{/if}
    <ToggleButton label={tr("app.plan.includedOnly")} pressed={includedOnly} bind:button={includedToggle}
      onclick={() => { includedOnly = !includedOnly; visibleCount = pageSize; }} />
  </div>
  <div class="plan-meta">
    <p role="status">{tr(activeSearch.trim() ? "app.plan.includedMatching" : "app.plan.included", { included: selection.includedCount, total: selection.keys.length })}</p>
    {#if !includedOnly && selection.keys.length}
      <div class="plan-bulk-actions">
        <ButtonRoot class="button secondary" disabled={disabled || selection.includedCount === selection.keys.length}
          onclick={() => onSelection(selection.keys, true)}>{search.trim() ? tr("app.plan.selectMatching") : tr("app.plan.selectAll")}</ButtonRoot>
        <ButtonRoot class="button secondary" disabled={disabled || selection.includedCount === 0}
          onclick={() => onSelection(selection.keys, false)}>{search.trim() ? tr("app.plan.deselectMatching") : tr("app.plan.deselectAll")}</ButtonRoot>
      </div>
    {/if}
  </div>
  <ul class="planned-changes">
    {#each spools as spool (spool.groupId)}
      <li>
        <fieldset>
          <legend>{spool.title}</legend>
          <ul>
            {#each spool.items as item (item.key)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={!item.excluded}
                    {disabled}
                    onchange={(event) => selectItem(event.currentTarget, item.key)}
                  />
                  <span>{item.label}</span>
                </label>
              </li>
            {/each}
          </ul>
        </fieldset>
      </li>
    {/each}
  </ul>
  {#if !spools.length}
    <p class="plan-empty">{includedOnly ? tr("app.plan.noIncluded") : tr("app.plan.noMatch")}</p>
  {:else if selection.visible.length > visibleCount}
    <PreviewPager count={visibleCount} total={selection.visible.length} more={tr("app.plan.more")}
      status={tr("app.plan.pager", { shown: Math.min(visibleCount, selection.visible.length), total: selection.visible.length })} onMore={() => visibleCount += pageSize} />
  {/if}
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.plan-details) { min-inline-size:0; padding-block:4px; }
  :global(.plan-trigger) { display:inline-flex; align-items:center; min-block-size:40px; border:0; background:transparent; padding:0; border-radius:6px; color:var(--accent-text); cursor:pointer; font:inherit; font-size:14px; font-weight:650; }
  :global(.plan-trigger:hover) { text-decoration:underline; text-underline-offset:3px; }
  .plan-empty, .plan-meta p[role="status"] { margin-block-start:6px; color:var(--muted); font-size:13px; }
  .plan-tools { display:grid; grid-template-columns:minmax(0, 1fr) auto; gap:8px; margin-block:8px; max-inline-size:32rem; }
  .plan-tools.only { grid-template-columns: auto; justify-content: start; }
  .plan-bulk-actions { display:flex; flex-wrap:wrap; gap:6px; }
  .plan-meta { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:8px; }
  .plan-meta p[role="status"] { font-variant-numeric:tabular-nums; }
  .planned-changes { display:grid; gap:14px; margin-block:12px; padding:0; list-style:none; font-size:13px; }
  .planned-changes ul { list-style:none; padding:0; }
  fieldset { min-inline-size:0; border:0; border-block-end:1px solid var(--line); padding:0 0 8px; }
  legend { color:var(--ink); font-weight:650; overflow-wrap:anywhere; }
  label { display:flex; align-items:flex-start; gap:10px; min-block-size:44px; border-radius:6px; cursor:pointer; padding:10px; overflow-wrap:anywhere; }
  label:hover { background:var(--accent-soft); }
  input { flex:none; block-size:16px; inline-size:16px; margin-block-start:2px; accent-color:var(--accent); }
  @media (max-width: 360px) { .plan-tools { grid-template-columns: minmax(0, 1fr); } }
  /* On paper every source's changes show, without the search and selection controls. */
  @media print {
    :global(.plan-details [data-sw-collapsible-panel][hidden]) { display:block !important; }
    :global(.plan-trigger), .plan-tools, .plan-bulk-actions { display:none !important; }
    label { min-block-size:0; padding:2px 0; }
    fieldset { break-inside:avoid; }
  }
</style>
