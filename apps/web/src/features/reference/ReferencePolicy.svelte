<script lang="ts">
  import {
    REFERENCE_FIELDS,
    type ReferenceField,
    type ReferencePolicy,
  } from "@spoolsync/core/core/reference";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { fieldLabel, tr } from "../../i18n";

  let {
    policy,
    onChange,
  }: { policy: ReferencePolicy; onChange: (policy: ReferencePolicy) => void } = $props();

  function apply(fields: readonly ReferenceField[], overwrite: readonly ReferenceField[]): void {
    onChange({
      fields: REFERENCE_FIELDS.filter((field) => fields.includes(field)),
      overwrite: REFERENCE_FIELDS.filter(
        (field) => overwrite.includes(field) && fields.includes(field),
      ),
    });
  }
</script>

<Collapsible.Root class="policy">
  <Collapsible.Trigger class="policy-trigger">
    {tr("app.ref.fields", { used: policy.fields.length, overwrite: policy.overwrite.length })}
  </Collapsible.Trigger>
  <Collapsible.Panel class="policy-body">
    <p>{tr("app.ref.policyText")}</p>
    <ul>
      {#each REFERENCE_FIELDS as field (field)}
        {@const used = policy.fields.includes(field)}
        <li>
          <span class="field">{fieldLabel(field)}</span>
          <label>
            <input
              type="checkbox"
              checked={used}
              aria-label={tr("app.ref.useFor", { field: fieldLabel(field) })}
              onchange={(event) =>
                apply(
                  event.currentTarget.checked
                    ? [...policy.fields, field]
                    : policy.fields.filter((f) => f !== field),
                  policy.overwrite,
                )
              }
            />{tr("app.ref.use")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={policy.overwrite.includes(field)}
              disabled={!used}
              aria-label={tr("app.ref.overwriteFor", { field: fieldLabel(field) })}
              onchange={(event) =>
                apply(
                  policy.fields,
                  event.currentTarget.checked
                    ? [...policy.overwrite, field]
                    : policy.overwrite.filter((f) => f !== field),
                )
              }
            />{tr("app.ref.overwrite")}
          </label>
        </li>
      {/each}
    </ul>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.policy) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 13px;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.policy:hover) {
    border-color: var(--line-strong);
  }
  :global(.policy-trigger) {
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
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.policy-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.policy-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.policy-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.policy-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.policy-body) {
    display: grid;
    gap: 10px;
    padding: 0 14px 12px;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 7px 10px;
    font-size: 12.5px;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  li:has(input:checked) {
    border-color: color-mix(in oklab, var(--primary) 35%, var(--line));
    background: color-mix(in oklab, var(--accent-soft) 65%, var(--paper));
  }
  .field {
    flex: 1;
    font-weight: 650;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    cursor: pointer;
    font-weight: 560;
  }
  input {
    inline-size: 16px;
    block-size: 16px;
    accent-color: var(--accent);
  }
</style>
