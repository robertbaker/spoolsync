<script lang="ts">
  import { tr } from "../../i18n";
  import { CLEANUP_RULES, type CleanupRuleId } from "@spoolsync/core/core/cleanup";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  let { enabled, onToggle }: {
    enabled: readonly CleanupRuleId[];
    onToggle: (rule: CleanupRuleId, on: boolean) => void;
  } = $props();
  const on = $derived(new Set(enabled));
</script>

<Collapsible.Root class="rules">
  <Collapsible.Trigger class="rules-trigger">{tr("app.clean.rules", { on: enabled.length, total: CLEANUP_RULES.length })}</Collapsible.Trigger>
  <Collapsible.Panel>
    <fieldset>
      <legend class="visually-hidden">{tr("app.clean.rulesLegend")}</legend>
      {#each CLEANUP_RULES as rule (rule.id)}
        <label class="rule">
          <input type="checkbox" checked={on.has(rule.id)} onchange={(event) => onToggle(rule.id, event.currentTarget.checked)} />
          <span><strong>{rule.label}</strong><small>{rule.description}</small></span>
        </label>
      {/each}
    </fieldset>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.rules) { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; }
  :global(.rules-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; padding: 10px 12px; cursor: pointer; font: inherit; font-size: 13px; font-weight: 650; text-align: start; }
  :global(.rules-trigger)::after { content: "+"; color: var(--accent-text); font-size: 16px; font-weight: 600; }
  :global(.rules-trigger[aria-expanded="true"])::after { content: "\2212"; }
  :global(.rules-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  fieldset { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: 8px; margin: 0; border: 0; padding: 0 12px 12px; }
  .rule { display: flex; align-items: flex-start; gap: 8px; border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; cursor: pointer; }
  .rule:has(input:checked) { border-color: color-mix(in oklab, var(--primary) 45%, var(--line)); }
  .rule input { inline-size: 16px; block-size: 16px; flex: none; margin-block-start: 2px; accent-color: var(--accent); }
  .rule span { display: grid; gap: 2px; min-inline-size: 0; }
  .rule small { color: var(--muted); font-size: 12px; line-height: 1.4; }
</style>
