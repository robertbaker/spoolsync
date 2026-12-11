<script lang="ts">
  import { describeRestoreField } from "../lib/rollback-presentation";
  import { rollbackOutcomeLabels, rollbackOutcomeStatuses, type RollbackOutcome } from "../lib/rollback-outcomes";

  let { outcomes, messages }: {
    outcomes: readonly RollbackOutcome[];
    messages: readonly string[];
  } = $props();

</script>

<h4 tabindex="-1">Restore results</h4>
{#each rollbackOutcomeStatuses as status (status)}
  {@const rows = outcomes.filter((row) => row.status === status)}
  {#if rows.length}
    <section aria-labelledby={`rollback-${status}`}>
      <h5 id={`rollback-${status}`}>{rollbackOutcomeLabels[status]} · {rows.length}</h5>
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
  <details>
    <summary>Spoolman messages</summary>
    <ul>{#each messages as item}<li>{item}</li>{/each}</ul>
  </details>
{/if}

<style>
  h4, h5 { margin-block: 4px; font-weight: 650; }
  section ul { border-block-start: 1px solid var(--line); max-block-size: 18rem; overflow: auto; }
  section li { display: grid; padding-block: 6px; border-block-end: 1px solid var(--line); overflow-wrap: anywhere; }
  small { color: var(--muted); }
  summary { cursor: pointer; }
</style>
