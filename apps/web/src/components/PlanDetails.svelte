<script lang="ts">
  import { changeParts, type PlannedChange } from "@spoolsync/core/core/compare";
  import { previewPlan } from "~/scripts/sync/plan-preview-data";

  let { sourceLabel, changes, excluded, disabled, onSelection, startOpen = false }: {
    sourceLabel: string;
    changes: readonly PlannedChange[];
    excluded: ReadonlySet<string>;
    disabled: boolean;
    onSelection: (key: string, include: boolean, description: string) => void;
    startOpen?: boolean;
  } = $props();

  const pageSize = 20;
  let visibleCount = $state(pageSize);
  const allSpools = $derived(previewPlan(changes, excluded));
  const keys = $derived(changes.flatMap((change) => changeParts(change).map((part) => part.key)));
  const spools = $derived(allSpools.slice(0, visibleCount));
  const includedCount = $derived(keys.filter((key) => !excluded.has(key)).length);

  function setAll(include: boolean): void {
    for (const spool of allSpools) {
      for (const item of spool.items) {
        if (item.excluded === include) {
          onSelection(item.key, include, `${item.short} for ${spool.title}`);
        }
      }
    }
  }
</script>

<details open={startOpen}>
  <summary>View changes for {sourceLabel}</summary>
  <p class="plan-instructions">Choose what to include for this source.</p>
  <div class="plan-meta">
    <p role="status">{includedCount} of {keys.length} changes included</p>
    {#if keys.length > 1}
      <div class="plan-bulk-actions">
        <button class="text-action" type="button" {disabled} onclick={() => setAll(includedCount < keys.length)}>
          {includedCount < keys.length ? "Select all" : "Deselect all"}
        </button>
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
                    onchange={(event) => onSelection(item.key, event.currentTarget.checked, `${item.short} for ${spool.title}`)}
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
  {#if changes.length > visibleCount}
    <button class="button secondary" type="button" onclick={() => visibleCount += pageSize}>Show more changes</button>
  {/if}
</details>

<style>
  details { flex-basis:100%; padding-block:4px; interpolate-size:allow-keywords; }
  details::details-content { overflow:clip; }
  @media (prefers-reduced-motion: no-preference) {
    @supports (interpolate-size: allow-keywords) {
      details::details-content {
        block-size:0;
        transition:block-size 160ms ease, content-visibility 160ms allow-discrete;
      }
      details[open]::details-content { block-size:auto; }
    }
  }
  summary { display:inline-flex; align-items:center; min-block-size:40px; border-radius:6px; color:var(--accent); cursor:pointer; font-size:14px; font-weight:650; }
  summary:hover { text-decoration:underline; text-underline-offset:3px; }
  .plan-instructions, .plan-meta p[role="status"] { margin-block-start:6px; color:var(--muted); font-size:13px; }
  .plan-meta { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:8px; }
  .plan-meta p[role="status"] { font-variant-numeric:tabular-nums; }
  .text-action { border:0; background:transparent; color:var(--accent); cursor:pointer; font:inherit; font-size:12px; font-weight:650; padding:4px 0; text-decoration:underline; text-underline-offset:3px; }
  .text-action:disabled { opacity:.5; cursor:not-allowed; }
  .planned-changes { display:grid; gap:10px; margin-block:12px; font-size:13px; }
  fieldset { min-inline-size:0; border:0; padding:0; }
  legend { color:var(--ink); font-weight:650; overflow-wrap:anywhere; }
  label { display:flex; align-items:flex-start; gap:10px; min-block-size:44px; border-radius:6px; cursor:pointer; padding:10px; overflow-wrap:anywhere; }
  label:hover { background:var(--accent-soft); }
  input { flex:none; block-size:16px; inline-size:16px; margin-block-start:2px; accent-color:var(--accent); }
</style>
