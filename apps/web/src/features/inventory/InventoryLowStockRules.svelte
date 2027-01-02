<script lang="ts">
  import type { CommonSpool } from "@spoolsync/core/core/model";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import {
    RULE_PERCENTAGES,
    scopeLabel,
    percentChoices,
    ruleEntries,
    scopeChoices,
    withOverride,
    type RuleScope,
  } from "./low-stock-choices";
  import { loadLowStockPolicy, saveLowStockOverrides } from "./low-stock-storage";

  let {
    id,
    spools,
    revision,
    onChange,
  }: {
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
  const selectedItem = $derived(
    choices.some(([value]) => value === item) ? item : (choices[0]?.[0] ?? ""),
  );
  const entries = $derived(ruleEntries(overrides, spools));

  function save(next: typeof overrides, done: string): boolean {
    if (!saveLowStockOverrides(next)) {
      message = tr("app.rules.saveFailed");
      return false;
    }
    message = done;
    onChange();
    return true;
  }

  function addRule(): void {
    if (!selectedItem) return;
    save(withOverride(overrides, scope, selectedItem, Number(percent)), tr("app.rules.saved"));
  }

  function changeRule(
    entryScope: RuleScope,
    key: string,
    value: string,
    select: HTMLSelectElement,
    previous: number,
  ): void {
    const ok = save(
      withOverride(overrides, entryScope, key, value ? Number(value) : null),
      value ? tr("app.rules.updated") : tr("app.rules.removed"),
    );
    if (!ok) select.value = String(previous);
  }
</script>

<section {id} class="rules-panel" aria-labelledby={`${id}-heading`}>
  <h3 id={`${id}-heading`}>{tr("app.rules.title")}</h3>
  <p class="hint">{tr("app.rules.hint")}</p>
  <div class="rule-form">
    <label>
      <span>{tr("app.rules.scope")}</span>
      <select bind:value={scope}>
        <option value="brands">{tr("app.rules.byBrand")}</option>
        <option value="materials">{tr("app.rules.byMaterial")}</option>
        <option value="spools">{tr("app.rules.bySpool")}</option>
      </select>
    </label>
    <label class="item">
      <span>{scopeLabel(scope)}</span>
      <select
        value={selectedItem}
        disabled={!choices.length}
        onchange={(event) => (item = event.currentTarget.value)}
      >
        {#each choices as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>{tr("app.inv.lowAt")}</span>
      <select bind:value={percent} aria-label={tr("app.rules.percentLabel")}>
        {#each RULE_PERCENTAGES as value (value)}
          <option value={String(value)}>{tr("app.inv.percent", { percent: value })}</option>
        {/each}
      </select>
    </label>
    <ButtonRoot class="button secondary" disabled={!choices.length} onclick={addRule}>
      {tr("app.rules.add")}
    </ButtonRoot>
  </div>
  {#if entries.length}
    <ul class="rule-list">
      {#each entries as entry (`${entry.scope}:${entry.key}`)}
        <li>
          <span><small>{scopeLabel(entry.scope)} ·</small>{entry.label}</span>
          <select
            aria-label={tr("app.rules.thresholdFor", { label: entry.label })}
            value={String(entry.percent)}
            onchange={(event) =>
              changeRule(
                entry.scope,
                entry.key,
                event.currentTarget.value,
                event.currentTarget,
                entry.percent,
              )
            }
          >
            <option value="">{tr("app.rules.useGlobal")}</option>
            {#each percentChoices(RULE_PERCENTAGES, entry.percent) as value (value)}
              <option value={String(value)}>{tr("app.inv.percent", { percent: value })}</option>
            {/each}
          </select>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">{tr("app.rules.none")}</p>
  {/if}
  <p class="hint" role="status">{message}</p>
</section>

<style>
  .rules-panel {
    display: grid;
    gap: 10px;
    padding: 15px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    box-shadow: var(--shadow-xs);
  }
  h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }
  .hint:empty {
    display: none;
  }
  .rule-form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
  }
  .rule-form label {
    display: grid;
    gap: 4px;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 600;
    min-inline-size: 0;
  }
  .rule-form .item {
    flex: 1 1 200px;
  }
  @media (max-width: 540px) {
    .rule-form > label:first-child {
      flex: 1 1 100%;
    }
    .rule-form > label:first-child select {
      inline-size: 100%;
    }
    .rule-form :global(.button) {
      flex: 1 1 100%;
      justify-content: center;
    }
  }
  select {
    min-block-size: 38px;
    max-inline-size: 100%;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.4rem;
    padding-inline-start: 10px;
    font-size: 13.5px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: var(--line-strong);
  }
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .rule-list {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rule-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    font-size: 13.5px;
    overflow-wrap: anywhere;
    box-shadow: var(--shadow-xs);
  }
  .rule-list small {
    color: var(--muted);
    font-size: 12.5px;
  }
</style>
