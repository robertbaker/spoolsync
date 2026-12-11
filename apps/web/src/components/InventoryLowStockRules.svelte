<script lang="ts">
  import type { CommonSpool } from "@spoolsync/core/core/model";
  import { loadLowStockPolicy, saveLowStockOverrides } from "~/lib/low-stock";
  import {
    RULE_PERCENTAGES,
    SCOPE_LABEL,
    percentChoices,
    ruleEntries,
    scopeChoices,
    withOverride,
    type RuleScope,
  } from "../lib/inventory-low-stock";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { id, spools, revision, onChange }: {
    id: string;
    spools: readonly CommonSpool[];
    /** Changes whenever the saved policy changes, so the list is read again. */
    revision: number;
    onChange: () => void;
  } = $props();

  let scope = $state<RuleScope>("materials");
  let item = $state("");
  let percent = $state("20");
  let message = $state("");

  const overrides = $derived.by(() => {
    void revision;
    return loadLowStockPolicy().overrides;
  });
  const choices = $derived(scopeChoices(spools, scope));
  const selectedItem = $derived(choices.some(([value]) => value === item) ? item : (choices[0]?.[0] ?? ""));
  const entries = $derived(ruleEntries(overrides, spools));

  function save(next: typeof overrides, done: string): boolean {
    if (!saveLowStockOverrides(next)) {
      message = "Could not save this rule in browser storage.";
      return false;
    }
    message = done;
    onChange();
    return true;
  }

  function addRule(): void {
    if (!selectedItem) return;
    save(withOverride(overrides, scope, selectedItem, Number(percent)), "Threshold rule saved.");
  }

  function changeRule(entryScope: RuleScope, key: string, value: string, select: HTMLSelectElement, previous: number): void {
    const ok = save(
      withOverride(overrides, entryScope, key, value ? Number(value) : null),
      value ? "Threshold rule updated." : "Custom rule removed.",
    );
    if (!ok) select.value = String(previous);
  }
</script>

<section {id} class="rules-panel" aria-labelledby={`${id}-heading`}>
  <h3 id={`${id}-heading`}>Custom thresholds</h3>
  <p class="hint">A spool rule overrides its material rule, which overrides its brand rule, then the global threshold. A percentage also sets the fallback for spools without a full weight. These rules stay in this browser unless you include them in a settings export.</p>
  <div class="rule-form">
    <label>
      <span>Rule scope</span>
      <select bind:value={scope}>
        <option value="brands">By brand</option>
        <option value="materials">By material</option>
        <option value="spools">By spool</option>
      </select>
    </label>
    <label class="item">
      <span>{SCOPE_LABEL[scope]}</span>
      <select value={selectedItem} disabled={!choices.length} onchange={(event) => item = event.currentTarget.value}>
        {#each choices as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Low at</span>
      <select bind:value={percent} aria-label="Low-stock percentage">
        {#each RULE_PERCENTAGES as value (value)}
          <option value={String(value)}>{value}%</option>
        {/each}
      </select>
    </label>
    <ButtonRoot class="button secondary" disabled={!choices.length} onclick={addRule}>Add rule</ButtonRoot>
  </div>
  {#if entries.length}
    <ul class="rule-list">
      {#each entries as entry (`${entry.scope}:${entry.key}`)}
        <li>
          <span><small>{SCOPE_LABEL[entry.scope]} · </small>{entry.label}</span>
          <select
            aria-label={`Threshold for ${entry.label}`}
            value={String(entry.percent)}
            onchange={(event) => changeRule(entry.scope, entry.key, event.currentTarget.value, event.currentTarget, entry.percent)}
          >
            <option value="">Use global</option>
            {#each percentChoices(RULE_PERCENTAGES, entry.percent) as value (value)}
              <option value={String(value)}>{value}%</option>
            {/each}
          </select>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">No custom rules yet.</p>
  {/if}
  <p class="hint" role="status">{message}</p>
</section>

<style>
  .rules-panel { display:grid; gap:10px; padding:14px; border:1px solid var(--line); border-radius:12px; corner-shape:squircle; background:var(--canvas); }
  h3 { margin:0; font-size:15px; font-weight:700; }
  .hint { margin:0; color:var(--muted); font-size:13px; line-height:1.45; }
  .hint:empty { display:none; }
  .rule-form { display:flex; flex-wrap:wrap; align-items:end; gap:10px; }
  .rule-form label { display:grid; gap:4px; color:var(--muted); font-size:12.5px; font-weight:600; min-inline-size:0; }
  .rule-form .item { flex:1 1 200px; }
  select { min-block-size:38px; max-inline-size:100%; border:1px solid var(--line-strong); border-radius:8px; background:var(--paper); color:var(--ink); padding:0 10px; font-size:14px; }
  select:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  .rule-list { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
  .rule-list li { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:1px solid var(--line); border-radius:10px; background:var(--paper); font-size:14px; overflow-wrap:anywhere; }
  .rule-list small { color:var(--muted); font-size:12.5px; }
</style>
