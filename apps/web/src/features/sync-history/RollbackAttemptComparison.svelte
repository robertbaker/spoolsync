<script lang="ts">
  import { tr } from "../../i18n";
  import { onMount, untrack } from "svelte";
  import { compareRollbackOutcomes, type RollbackAttempt, type RollbackOutcome } from "@spoolsync/core/workflow";
  import { describeRestoreField, describeRollbackAttempt, rollbackOutcomeLabel } from "./rollback-presentation";
  import ToggleButton from "../../components/ToggleButton.svelte";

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
    { key: "rows" },
    { key: "restoredAfterFailure" },
    { key: "stillFailed" },
    { key: "needsReview" },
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
          <option value={attempt.id} disabled={second !== undefined && number >= second.number}>{name}</option>
        {/each}
      </select>
    </label>
    <label>
      {tr("app.rb.later")}
      <select bind:value={secondId}>
        {#each options as { attempt, name, number } (attempt.id)}
          <option value={attempt.id} disabled={first !== undefined && number <= first.number}>{name}</option>
        {/each}
      </select>
    </label>
  </div>
  {#if comparison && first && second}
    <p class="muted" role="status">{tr("app.rb.summary", { restored: comparison.restoredAfterFailure.length, failed: comparison.stillFailed.length, review: comparison.needsReview.length })}</p>
    <div class="button-row" role="group" aria-label={tr("app.rb.filterLabel")}>
      {#each filters as choice (choice.key)}
        <ToggleButton label={tr(`app.rb.filter.${choice.key}`)} pressed={filter === choice} count={comparison[choice.key].length}
          onclick={() => filter = choice} />
      {/each}
    </div>
    {#if rows.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll the comparison) -->
    <div class="comparison-scroll" role="region" aria-label={tr("app.rb.tableRegion")} tabindex="0">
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
              <th scope="row"><strong>{row.field.label} · #{row.field.sourceId}</strong><small>{describeRestoreField(row.field)}</small></th>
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
  .comparison { display: grid; gap: 8px; min-inline-size: 0; }
  h4 { margin: 0; font-weight: 650; }
  .pickers { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); }
  label { display: grid; gap: 4px; min-inline-size: 0; font-size: 13px; font-weight: 650; }
  select { min-block-size: 42px; inline-size: 100%; padding-block: 0.45rem; padding-inline-start: 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); }
  .comparison-scroll { max-block-size: 24rem; overflow: auto; border: 1px solid var(--line); border-radius: 8px; }
  table { table-layout: fixed; inline-size: 100%; min-inline-size: 17rem; font-size: 13px; }
  thead { position: sticky; inset-block-start: 0; background: var(--paper); }
  th, td { padding: 8px; text-align: start; vertical-align: top; overflow-wrap: anywhere; border-block-end: 1px solid var(--line); }
  th:first-child { inline-size: 40%; }
  small { display: block; margin-block-start: 3px; color: var(--muted); font-weight: 400; }
  .muted { color: var(--muted); font-size: 13px; }
</style>
