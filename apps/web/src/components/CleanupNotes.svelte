<script lang="ts">
  import type { CleanupWarning } from "@spoolsync/core/core/cleanup";
  import { FIELD_LABELS } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import type { DuplicateGroup } from "@spoolsync/core/workflow";

  import { formatWeight } from "~/lib/units";

  import { spoolLabel } from "../lib/cleanup-presentation";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { duplicates, warnings, spools }: {
    /** Spools that would look the same once the accepted changes are applied. Nothing is merged. */
    duplicates: readonly DuplicateGroup[];
    /** Values that look wrong but have no single fix, so they are never changed automatically. */
    warnings: readonly CleanupWarning[];
    spools: ReadonlyMap<string, CommonSpool>;
  } = $props();

  const describe = (spool: CommonSpool) =>
    `${spoolLabel(spool, spool.sourceId)} (ID ${spool.sourceId}${
      spool.remainingWeight === null ? "" : `, ${formatWeight(spool.remainingWeight)} left`
    })`;
</script>

{#if duplicates.length}
  <div class="notice duplicates" role="status">
    <p><strong>Possible duplicates after cleanup</strong></p>
    <p>These spools would look the same once your accepted changes are applied. Nothing is merged; check them in Inventory.</p>
    <ul>
      {#each duplicates.slice(0, 8) as group, index (index)}
        <li>{SOURCE_LABELS[group.source]}: {group.spools.map(describe).join(" and ")}</li>
      {/each}
    </ul>
  </div>
{/if}

{#if warnings.length}
  <Collapsible.Root class="warnings">
    <Collapsible.Trigger class="warnings-trigger">Values to check ({warnings.length})</Collapsible.Trigger>
    <Collapsible.Panel>
    <p>These look wrong but have no single fix, so they are never changed automatically.</p>
    <ul>
      {#each warnings.slice(0, 100) as warning, index (index)}
        <li>
          {spoolLabel(spools.get(warning.spoolKey), warning.spoolKey)} ({SOURCE_LABELS[warning.source]} ID {warning.sourceId}),
          {FIELD_LABELS[warning.field]}: {warning.message}
        </li>
      {/each}
    </ul>
    {#if warnings.length > 100}<p>and {warnings.length - 100} more</p>{/if}
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  .duplicates { margin: 0; }
  .duplicates p { margin: 0 0 4px; }
  .duplicates ul, :global(.warnings) ul { display: grid; gap: 4px; margin: 6px 0 0; padding-inline-start: 1.2em; }
  :global(.warnings) { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; font-size: 13px; }
  :global(.warnings-trigger) { display: flex; width: 100%; text-align: start; border: 0; background: transparent; padding: 10px 12px; color: var(--ink); cursor: pointer; font: inherit; font-weight: 650; }
  :global(.warnings) :global([data-sw-collapsible-panel]) { padding: 0 12px 12px; }
  :global(.warnings) :global([data-sw-collapsible-panel]) > p { margin-block: 0 6px; color: var(--muted); font-size: 12px; }
  :global(.warnings) ul { overflow-wrap: anywhere; }
</style>
