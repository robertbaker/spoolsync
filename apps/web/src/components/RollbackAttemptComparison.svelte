<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { compareRollbackOutcomes, type RollbackOutcome } from "@spoolsync/core/workflow";
  import { describeRestoreField, describeRollbackAttempt, rollbackOutcomeLabels } from "../lib/rollback-presentation";
  import type { RollbackAttempt } from "../lib/rollback-report-storage";

  let { attempts, currentId }: { attempts: readonly RollbackAttempt[]; currentId: string } = $props();
  const initial = untrack(() => {
    const index = attempts.findIndex(({ id }) => id === currentId);
    return {
      first: attempts[index > 0 ? index - 1 : 0]?.id ?? "",
      second: attempts[Math.max(1, index)]?.id ?? "",
    };
  });
  let firstId = $state(initial.first);
  let secondId = $state(initial.second);
  const filters = [
    { key: "rows", label: "All fields", empty: "No fields to compare." },
    { key: "restoredAfterFailure", label: "Fixed by retry", empty: "No earlier failures were restored in the later attempt." },
    { key: "stillFailed", label: "Still failed", empty: "No fields failed in both attempts." },
    { key: "needsReview", label: "Needs review", empty: "No earlier failures were skipped, unverified, or omitted in the later attempt." },
  ] as const;
  let filter = $state.raw<(typeof filters)[number]>(filters[0]);
  let heading = $state<HTMLHeadingElement>();
  const options = $derived(attempts.map((attempt, index) => ({
    attempt,
    name: describeRollbackAttempt(attempt, index + 1),
    number: index + 1,
  })));
  const first = $derived(options.find(({ attempt }) => attempt.id === firstId));
  const second = $derived(options.find(({ attempt }) => attempt.id === secondId));
  const comparison = $derived(first && second
    ? compareRollbackOutcomes(first.attempt.outcomes, second.attempt.outcomes)
    : undefined);
  const rows = $derived(comparison?.[filter.key] ?? []);

  onMount(() => heading?.focus());
</script>

{#snippet outcomeCell(outcome: RollbackOutcome | undefined)}
  {#if outcome}
    <strong>{rollbackOutcomeLabels[outcome.status]}</strong>
    {#if outcome.reason}<small>{outcome.reason}</small>{/if}
  {:else}
    <span class="muted">Not included</span>
  {/if}
{/snippet}

<section class="comparison" aria-labelledby="rollback-comparison-heading">
  <h4 id="rollback-comparison-heading" tabindex="-1" bind:this={heading}>Compare rollback attempts</h4>
  <div class="pickers">
    <label>
      Earlier attempt
      <select bind:value={firstId}>
        {#each options as { attempt, name, number } (attempt.id)}
          <option value={attempt.id} disabled={second !== undefined && number >= second.number}>{name}</option>
        {/each}
      </select>
    </label>
    <label>
      Later attempt
      <select bind:value={secondId}>
        {#each options as { attempt, name, number } (attempt.id)}
          <option value={attempt.id} disabled={first !== undefined && number <= first.number}>{name}</option>
        {/each}
      </select>
    </label>
  </div>
  {#if comparison && first && second}
    <p class="muted" role="status">{comparison.restoredAfterFailure.length} restored after failure · {comparison.stillFailed.length} still failed · {comparison.needsReview.length} to review</p>
    <div class="button-row" role="group" aria-label="Filter field outcomes">
      {#each filters as choice (choice.key)}
        <button class="button secondary" type="button" aria-pressed={filter === choice} onclick={() => filter = choice}>{choice.label}</button>
      {/each}
    </div>
    {#if rows.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll the comparison) -->
    <div class="comparison-scroll" role="region" aria-label="Field outcome comparison" tabindex="0">
      <table aria-label="Field outcomes by attempt">
        <thead>
          <tr>
            <th scope="col">Spool and field</th>
            <th scope="col">Attempt {first.number}</th>
            <th scope="col">Attempt {second.number}</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.key)}
            <tr>
              <th scope="row"><strong>{row.field.label} · #{row.field.sourceId}</strong><small>{describeRestoreField(row.field)}</small></th>
              <td>{@render outcomeCell(row.first)}</td>
              <td>{@render outcomeCell(row.second)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {:else}
      <p class="muted" role="status">{filter.empty}</p>
    {/if}
  {/if}
</section>

<style>
  .comparison { display: grid; gap: 8px; min-inline-size: 0; }
  h4 { margin: 0; font-weight: 650; }
  .pickers { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); }
  label { display: grid; gap: 4px; min-inline-size: 0; font-size: 13px; font-weight: 650; }
  select { min-block-size: 42px; inline-size: 100%; padding-inline: 8px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
  .comparison-scroll { max-block-size: 24rem; overflow: auto; border: 1px solid var(--line); border-radius: 8px; }
  table { table-layout: fixed; inline-size: 100%; min-inline-size: 17rem; font-size: 13px; }
  thead { position: sticky; inset-block-start: 0; background: var(--paper); }
  th, td { padding: 8px; text-align: start; vertical-align: top; overflow-wrap: anywhere; border-block-end: 1px solid var(--line); }
  th:first-child { inline-size: 40%; }
  small { display: block; margin-block-start: 3px; color: var(--muted); font-weight: 400; }
  .muted { color: var(--muted); font-size: 13px; }
  .button.secondary[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
</style>
