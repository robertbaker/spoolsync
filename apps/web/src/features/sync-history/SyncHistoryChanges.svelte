<script lang="ts">
  import type { SyncHistoryChange } from "@spoolsync/core/workflow";

  import { tr } from "../../i18n";
  import { describeSyncHistoryChange } from "./history-presentation";

  let {
    changes,
    firstLabel,
    secondLabel,
    empty,
  }: {
    changes: readonly SyncHistoryChange[];
    firstLabel: string;
    secondLabel: string;
    empty: string;
  } = $props();
</script>

{#if changes.length}
  <ul aria-label={tr("app.hist.changesLabel")}>
    {#each changes as change (`${change.kind}:${change.key}`)}
      {@const detail = describeSyncHistoryChange(change)}
      <li>
        <strong>{change.title}</strong>
        <span>{detail.label}</span>
        <dl>
          <div>
            <dt>{firstLabel}</dt>
            <dd>{detail.from}</dd>
          </div>
          <div>
            <dt>{secondLabel}</dt>
            <dd>{detail.to}</dd>
          </div>
        </dl>
      </li>
    {/each}
  </ul>
{:else}
  <p role="status">{empty}</p>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.625rem;
    overflow-wrap: anywhere;
  }
  li {
    display: grid;
    gap: 0.45rem;
    padding: 0.75rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-elevated);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  li:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  li > strong {
    color: var(--ink);
    font-size: 0.9rem;
    font-weight: 660;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  li > span {
    color: var(--muted);
    font-size: 0.8125rem;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
    margin: 0;
  }
  dl > div {
    display: grid;
    gap: 0.15rem;
    min-inline-size: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    padding: 0.5rem 0.65rem;
  }
  dt {
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  p {
    margin: 0;
    padding: 0.75rem;
    border: 1px dashed var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 0.825rem;
    line-height: 1.5;
  }
  dd {
    margin: 0;
    font-size: 0.825rem;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  dl > div:first-child {
    background: color-mix(in oklab, var(--danger) 7%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 30%, var(--line));
  }
  dl > div:first-child dt {
    color: var(--danger);
  }
  dl > div:first-child dd {
    color: var(--muted);
    text-decoration: line-through;
    text-decoration-color: color-mix(in oklab, var(--danger) 55%, transparent);
  }
  dl > div:last-child {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line));
  }
  dl > div:last-child dt {
    color: var(--accent-text);
  }
  dl > div:last-child dd {
    color: var(--ink);
    font-weight: 620;
  }
  @media (max-width: 480px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    li {
      transition: none;
    }
  }
</style>
