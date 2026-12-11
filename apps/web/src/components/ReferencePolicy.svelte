<script lang="ts">
  import { FIELD_LABELS } from "@spoolsync/core/core/compare";
  import { REFERENCE_FIELDS, type ReferenceField, type ReferencePolicy } from "@spoolsync/core/core/reference";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { policy, onChange }: { policy: ReferencePolicy; onChange: (policy: ReferencePolicy) => void } = $props();

  function apply(fields: readonly ReferenceField[], overwrite: readonly ReferenceField[]): void {
    onChange({
      fields: REFERENCE_FIELDS.filter((field) => fields.includes(field)),
      overwrite: REFERENCE_FIELDS.filter((field) => overwrite.includes(field) && fields.includes(field)),
    });
  }
</script>

<Collapsible.Root class="policy">
  <Collapsible.Trigger class="policy-trigger">Fields ({policy.fields.length} used, {policy.overwrite.length} may overwrite)</Collapsible.Trigger>
  <Collapsible.Panel class="policy-body">
    <p>
      By default the reference only fills in values you are missing. Turn on Overwrite for a field to
      also be offered corrections where your value differs; you still accept each one. The brand is
      how spools are matched and the price is what you paid, so both are off.
    </p>
    <ul>
      {#each REFERENCE_FIELDS as field (field)}
        {@const used = policy.fields.includes(field)}
        <li>
          <span class="field">{FIELD_LABELS[field]}</span>
          <label><input type="checkbox" checked={used} aria-label={`Use the reference for ${FIELD_LABELS[field]}`}
            onchange={(event) => apply(event.currentTarget.checked ? [...policy.fields, field] : policy.fields.filter((f) => f !== field), policy.overwrite)} />Use</label>
          <label><input type="checkbox" checked={policy.overwrite.includes(field)} disabled={!used} aria-label={`Allow the reference to overwrite ${FIELD_LABELS[field]}`}
            onchange={(event) => apply(policy.fields, event.currentTarget.checked ? [...policy.overwrite, field] : policy.overwrite.filter((f) => f !== field))} />Overwrite</label>
        </li>
      {/each}
    </ul>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.policy) { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; font-size: 13px; }
  :global(.policy-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; padding: 10px 12px; cursor: pointer; font: inherit; font-weight: 650; text-align: start; }
  :global(.policy-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.policy-body) { display: grid; gap: 10px; padding: 0 12px 12px; }
  p { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font-size: 12.5px; }
  .field { flex: 1; font-weight: 650; }
  label { display: inline-flex; align-items: center; gap: 4px; color: var(--muted); cursor: pointer; }
  input { inline-size: 16px; block-size: 16px; accent-color: var(--accent); }
</style>
