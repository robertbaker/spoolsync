<script lang="ts">
  import { tr } from "../lib/i18n";
  import type { SyncHistoryChange } from "@spoolsync/core/workflow";
  import { describeSyncHistoryChange } from "../lib/sync-history-presentation";

  let { changes, firstLabel, secondLabel, empty }: {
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
          <div><dt>{firstLabel}</dt><dd>{detail.from}</dd></div>
          <div><dt>{secondLabel}</dt><dd>{detail.to}</dd></div>
        </dl>
      </li>
    {/each}
  </ul>
{:else}
  <p role="status">{empty}</p>
{/if}

<style>
  ul { list-style: none; padding: 0; margin-block: 8px 12px; overflow-wrap: anywhere; }
  li { display: grid; gap: 4px; border-block-end: 1px solid var(--line); padding-block: 8px; }
  li > span { color: var(--muted); font-size: 13px; }
  dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 0; }
  dl > div { min-inline-size: 0; border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; }
  dt { font-size: 12px; }
  dt, p { color: var(--muted); }
  dd { margin: 0; }
  @media (max-width: 480px) { dl { grid-template-columns: minmax(0, 1fr); } }
</style>
