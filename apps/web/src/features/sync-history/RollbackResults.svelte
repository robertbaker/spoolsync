<script lang="ts">
  import { tr } from "../../i18n";
  import { rollbackOutcomeStatuses, type RollbackOutcome } from "@spoolsync/core/workflow";
  import { describeRestoreField, rollbackOutcomeLabel } from "./rollback-presentation";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  let { outcomes, messages }: {
    outcomes: readonly RollbackOutcome[];
    messages: readonly string[];
  } = $props();

</script>

<h4 tabindex="-1">{tr("app.rb.results")}</h4>
{#each rollbackOutcomeStatuses as status (status)}
  {@const rows = outcomes.filter((row) => row.status === status)}
  {#if rows.length}
    <section class="outcome-group" data-status={status} aria-labelledby={`rollback-${status}`}>
      <h5 id={`rollback-${status}`}>{rollbackOutcomeLabel(status)} · {rows.length}</h5>
      <ul>
        {#each rows as row (JSON.stringify([row.sourceId, row.field]))}
          <li>
            <strong>{row.label} · #{row.sourceId}</strong>
            <span>{describeRestoreField(row)}</span>
            {#if row.reason}<small>{row.reason}</small>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/each}
{#if messages.length}
  <Collapsible.Root>
    <Collapsible.Trigger class="messages-trigger">{tr("app.rb.messages")}</Collapsible.Trigger>
    <Collapsible.Panel>
      <ul>{#each messages as item}<li>{item}</li>{/each}</ul>
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  h4, h5 { margin-block: 4px; font-weight: 650; }
  .outcome-group { margin-block-start: 10px; }
  .outcome-group[data-status="restored"] h5 { color: var(--green); }
  .outcome-group[data-status="failed"] h5 { color: var(--danger); }
  .outcome-group[data-status="unverified"] h5 { color: var(--warning); }
  section ul { border-block-start: 1px solid var(--line); max-block-size: 18rem; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
  section li { display: grid; gap: 2px; padding-block: 8px; border-block-end: 1px solid var(--line); overflow-wrap: anywhere; }
  small { color: var(--muted); }
  :global(.messages-trigger) { display: inline-flex; align-items: center; min-block-size: 36px; border: 0; background: transparent; padding: 0; color: var(--accent-text); cursor: pointer; font: inherit; font-weight: 650; }
</style>
