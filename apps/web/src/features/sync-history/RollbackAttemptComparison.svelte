<script lang="ts">
  import {
    compareRollbackOutcomes,
    type RollbackAttempt,
    type RollbackOutcome,
  } from "@spoolsync/core/workflow";
  import { onMount, untrack } from "svelte";

  import ToggleButton from "../../components/ToggleButton.svelte";
  import { tr } from "../../i18n";
  import {
    describeRestoreField,
    describeRollbackAttempt,
    rollbackOutcomeLabel,
  } from "./rollback-presentation";

  let { attempts, currentId }: { attempts: readonly RollbackAttempt[]; currentId: string } =
    $props();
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
    { key: "rows" },
    { key: "restoredAfterFailure" },
    { key: "stillFailed" },
    { key: "needsReview" },
  ] as const;
  let filter = $state.raw<(typeof filters)[number]>(filters[0]);
  let heading = $state<HTMLHeadingElement>();
  const options = $derived(
    attempts.map((attempt, index) => ({
      attempt,
      name: describeRollbackAttempt(attempt, index + 1),
      number: index + 1,
    })),
  );
  const first = $derived(options.find(({ attempt }) => attempt.id === firstId));
  const second = $derived(options.find(({ attempt }) => attempt.id === secondId));
  const comparison = $derived(
    first && second
      ? compareRollbackOutcomes(first.attempt.outcomes, second.attempt.outcomes)
      : undefined,
  );
  const rows = $derived(comparison?.[filter.key] ?? []);

  onMount(() => heading?.focus());
</script>

{#snippet outcomeCell(outcome: RollbackOutcome | undefined)}
  {#if outcome}
    <strong>{rollbackOutcomeLabel(outcome.status)}</strong>
    {#if outcome.reason}<small>{outcome.reason}</small>{/if}
  {:else}
    <span class="muted">{tr("app.rb.notIncluded")}</span>
  {/if}
{/snippet}

<section class="comparison" aria-labelledby="rollback-comparison-heading">
  <h4 id="rollback-comparison-heading" tabindex="-1" bind:this={heading}>{tr("app.rb.compare")}</h4>
  <div class="pickers">
    <label>
      {tr("app.rb.earlier")}
      <select bind:value={firstId}>
        {#each options as { attempt, name, number } (attempt.id)}
          <option value={attempt.id} disabled={second !== undefined && number >= second.number}>
            {name}
          </option>
        {/each}
      </select>
    </label>
    <label>
      {tr("app.rb.later")}
      <select bind:value={secondId}>
        {#each options as { attempt, name, number } (attempt.id)}
          <option value={attempt.id} disabled={first !== undefined && number <= first.number}>
            {name}
          </option>
        {/each}
      </select>
    </label>
  </div>
  {#if comparison && first && second}
    <p class="muted" role="status">
      {tr("app.rb.summary", {
        restored: comparison.restoredAfterFailure.length,
        failed: comparison.stillFailed.length,
        review: comparison.needsReview.length,
      })}
    </p>
    <div class="button-row" role="group" aria-label={tr("app.rb.filterLabel")}>
      {#each filters as choice (choice.key)}
        <ToggleButton
          label={tr(`app.rb.filter.${choice.key}`)}
          pressed={filter === choice}
          count={comparison[choice.key].length}
          onclick={() => (filter = choice)}
        />
      {/each}
    </div>
    {#if rows.length}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll the comparison) -->
      <div
        class="comparison-scroll"
        role="region"
        aria-label={tr("app.rb.tableRegion")}
        tabindex="0"
      >
        <table aria-label={tr("app.rb.table")}>
          <thead>
            <tr>
              <th scope="col">{tr("app.rb.spoolField")}</th>
              <th scope="col">{tr("app.rb.attemptN", { number: first.number })}</th>
              <th scope="col">{tr("app.rb.attemptN", { number: second.number })}</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row (row.key)}
              <tr>
                <th scope="row">
                  <strong>{row.field.label} · #{row.field.sourceId}</strong><small>
                    {describeRestoreField(row.field)}
                  </small>
                </th>
                <td>{@render outcomeCell(row.first)}</td>
                <td>{@render outcomeCell(row.second)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="muted" role="status">{tr(`app.rb.filter.${filter.key}.empty`)}</p>
    {/if}
  {/if}
</section>

<style>
  .comparison {
    display: grid;
    gap: 0.75rem;
    min-inline-size: 0;
  }
  h4 {
    margin: 0;
    color: var(--ink);
    font-size: 0.95rem;
    font-weight: 680;
    letter-spacing: -0.015em;
  }
  .pickers {
    display: grid;
    gap: 0.625rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  label {
    display: grid;
    gap: 0.3rem;
    min-inline-size: 0;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 640;
  }
  select {
    min-block-size: 2.625rem;
    inline-size: 100%;
    padding-block: 0.45rem;
    padding-inline-start: 0.7rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background-color: var(--paper);
    color: var(--ink);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .button-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .comparison-scroll {
    max-block-size: 24rem;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .comparison-scroll:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  table {
    table-layout: fixed;
    inline-size: 100%;
    min-inline-size: 17rem;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  thead {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--surface-subtle);
  }
  thead th {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    border-block-end: 1px solid var(--line-strong);
  }
  th,
  td {
    padding: 0.625rem 0.75rem;
    text-align: start;
    vertical-align: top;
    overflow-wrap: anywhere;
    border-block-end: 1px solid var(--line);
  }
  tbody tr {
    transition: background-color 120ms var(--ease-out);
  }
  tbody tr:hover {
    background: color-mix(in oklab, var(--surface-subtle) 65%, transparent);
  }
  tbody tr:last-child :is(th, td) {
    border-block-end: 0;
  }
  th:first-child {
    inline-size: 40%;
  }
  small {
    display: block;
    margin-block-start: 0.2rem;
    color: var(--muted);
    font-weight: 400;
    line-height: 1.4;
  }
  .muted {
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  @media (prefers-reduced-motion: reduce) {
    select,
    tbody tr {
      transition: none;
    }
  }
</style>
