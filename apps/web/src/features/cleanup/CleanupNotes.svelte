<script lang="ts">
  import type { CleanupWarning } from "@spoolsync/core/core/cleanup";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import type { DuplicateGroup } from "@spoolsync/core/workflow";
  import { formatWeight } from "@spoolsync/web-shared/features/units/units";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { fieldLabel, tr } from "../../i18n";
  import { spoolLabel } from "./cleanup-presentation";

  let {
    duplicates,
    warnings,
    spools,
  }: {
    /** Spools that would look the same once the accepted changes are applied. Nothing is merged. */
    duplicates: readonly DuplicateGroup[];
    /** Values that look wrong but have no single fix, so they are never changed automatically. */
    warnings: readonly CleanupWarning[];
    spools: ReadonlyMap<string, CommonSpool>;
  } = $props();

  const describe = (spool: CommonSpool) =>
    `${spoolLabel(spool, spool.sourceId)} (ID ${spool.sourceId}${
      spool.remainingWeight === null
        ? ""
        : `, ${tr("app.clean.left", { weight: formatWeight(spool.remainingWeight) })}`
    })`;
</script>

{#if duplicates.length}
  <div class="notice duplicates" role="status">
    <p><strong>{tr("app.clean.dupTitle")}</strong></p>
    <p>{tr("app.clean.dupText")}</p>
    <ul>
      {#each duplicates.slice(0, 8) as group, index (index)}
        <li>
          {SOURCE_LABELS[group.source]}: {group.spools.map(describe).join(tr("app.clean.and"))}
        </li>
      {/each}
    </ul>
  </div>
{/if}

{#if warnings.length}
  <Collapsible.Root class="warnings">
    <Collapsible.Trigger class="warnings-trigger">
      {tr("app.clean.warnings", { count: warnings.length })}
    </Collapsible.Trigger>
    <Collapsible.Panel>
      <p>{tr("app.clean.warningsText")}</p>
      <ul>
        {#each warnings.slice(0, 100) as warning, index (index)}
          <li>
            {spoolLabel(spools.get(warning.spoolKey), warning.spoolKey)} ({
              SOURCE_LABELS[warning.source]
            }
            ID {warning.sourceId}), {fieldLabel(warning.field)}: {warning.message}
          </li>
        {/each}
      </ul>
      {#if warnings.length > 100}
        <p>{tr("app.clean.andMore", { count: warnings.length - 100 })}</p>
      {/if}
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  .duplicates {
    margin: 0;
  }
  .duplicates p {
    margin: 0 0 4px;
  }
  .duplicates ul,
  :global(.warnings) ul {
    display: grid;
    gap: 4px;
    margin: 6px 0 0;
    padding-inline-start: 1.2em;
  }
  :global(.warnings) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 13px;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.warnings:hover) {
    border-color: var(--line-strong);
  }
  :global(.warnings-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.warnings-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.warnings-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    border-radius: var(--radius-md);
  }
  :global(.warnings-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    text-align: start;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    padding: 10px 14px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    transition: color 140ms var(--ease-out);
  }
  :global(.warnings-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.warnings) :global([data-sw-collapsible-panel]) {
    padding: 0 14px 12px;
  }
  :global(.warnings) :global([data-sw-collapsible-panel]) > p {
    margin-block: 0 6px;
    color: var(--muted);
    font-size: 12px;
  }
  :global(.warnings) ul {
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: 12.5px;
  }
</style>
