<script lang="ts">
  import { rollbackOutcomeStatuses, type RollbackOutcome } from "@spoolsync/core/workflow";

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import { describeRestoreField, rollbackOutcomeLabel } from "./rollback-presentation";

  let {
    outcomes,
    messages,
  }: {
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
      <ul>
        {#each messages as item}<li>{item}</li>{/each}
      </ul>
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  h4 {
    margin: 0;
    color: var(--ink);
    font-size: 0.95rem;
    font-weight: 680;
    letter-spacing: -0.015em;
  }
  .outcome-group {
    display: grid;
    gap: 0.5rem;
    margin-block-start: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  .outcome-group h5 {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    margin: 0;
    padding: 0.2rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    color: var(--ink);
    font-size: 0.78rem;
    font-weight: 680;
    font-variant-numeric: tabular-nums;
  }
  .outcome-group[data-status="restored"] {
    border-color: color-mix(in oklab, var(--success) 30%, var(--line));
  }
  .outcome-group[data-status="restored"] h5 {
    border-color: color-mix(in oklab, var(--success) 32%, transparent);
    background: color-mix(in oklab, var(--success) 10%, var(--paper));
    color: var(--success);
  }
  .outcome-group[data-status="failed"] {
    border-color: color-mix(in oklab, var(--danger) 30%, var(--line));
  }
  .outcome-group[data-status="failed"] h5 {
    border-color: color-mix(in oklab, var(--danger) 32%, transparent);
    background: color-mix(in oklab, var(--danger) 10%, var(--paper));
    color: var(--danger);
  }
  .outcome-group[data-status="unverified"] {
    border-color: color-mix(in oklab, var(--warning) 35%, var(--line));
  }
  .outcome-group[data-status="unverified"] h5 {
    border-color: color-mix(in oklab, var(--warning) 36%, transparent);
    background: color-mix(in oklab, var(--warning) 12%, var(--paper));
    color: var(--warning);
  }
  section ul {
    list-style: none;
    margin: 0;
    padding: 0.125rem;
    display: grid;
    gap: 0.375rem;
    max-block-size: 18rem;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }
  section li {
    display: grid;
    gap: 0.15rem;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: var(--paper);
    color: var(--ink);
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  section li strong {
    font-weight: 640;
  }
  small {
    color: var(--muted);
    font-size: 0.79rem;
    line-height: 1.4;
  }
  :global(.messages-trigger) {
    display: inline-flex;
    align-items: center;
    min-block-size: 2.25rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: transparent;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 640;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  :global(.messages-trigger:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 24%, transparent);
  }
  :global(.messages-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
  }
  @media (prefers-reduced-motion: reduce) {
    :global(.messages-trigger) {
      transition: none;
    }
  }
</style>
