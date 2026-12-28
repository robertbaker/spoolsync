<script lang="ts">
  import { CLEANUP_RULES, type CleanupRuleId } from "@spoolsync/core/core/cleanup";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";

  let {
    enabled,
    onToggle,
  }: {
    enabled: readonly CleanupRuleId[];
    onToggle: (rule: CleanupRuleId, on: boolean) => void;
  } = $props();
  const on = $derived(new Set(enabled));
</script>

<Collapsible.Root class="rules">
  <Collapsible.Trigger class="rules-trigger">
    {tr("app.clean.rules", { on: enabled.length, total: CLEANUP_RULES.length })}
  </Collapsible.Trigger>
  <Collapsible.Panel>
    <fieldset>
      <legend class="visually-hidden">{tr("app.clean.rulesLegend")}</legend>
      {#each CLEANUP_RULES as rule (rule.id)}
        <label class="rule">
          <input
            type="checkbox"
            checked={on.has(rule.id)}
            onchange={(event) => onToggle(rule.id, event.currentTarget.checked)}
          />
          <span><strong>{rule.label}</strong><small>{rule.description}</small></span>
        </label>
      {/each}
    </fieldset>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.rules) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.rules:hover) {
    border-color: var(--line-strong);
  }
  :global(.rules-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: inherit;
    padding: 10px 14px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.rules-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.rules-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.rules-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.rules-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  fieldset {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: 8px;
    margin: 0;
    border: 0;
    padding: 0 12px 12px;
  }
  .rule {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 9px 11px;
    font-size: 12.5px;
    cursor: pointer;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .rule:hover {
    border-color: var(--line-strong);
  }
  .rule:has(input:checked) {
    border-color: color-mix(in oklab, var(--primary) 38%, var(--line));
    background: color-mix(in oklab, var(--accent-soft) 70%, var(--paper));
  }
  .rule input {
    inline-size: 16px;
    block-size: 16px;
    flex: none;
    margin-block-start: 2px;
    accent-color: var(--accent);
  }
  .rule span {
    display: grid;
    gap: 2px;
    min-inline-size: 0;
  }
  .rule strong {
    font-weight: 660;
  }
  .rule small {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
  }
</style>
