<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { visitHasChanges, visitText, visitTotals, type VisitSummary } from "@spoolsync/core/workflow";

  import type { ChartFormat } from "../lib/insights-charts";
  import type { InsightsHistory } from "../lib/insights-history";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { history, format }: { history: InsightsHistory; format: ChartFormat } = $props();

  const MOVERS_SHOWN = 5;
  const collator = new Intl.Collator(undefined, { numeric: true });
  let copyStatus = $state("");

  const pending = $derived(history.files.filter((file) => file.state !== "compared"));
  const totals = $derived(visitTotals(history.visits));
  const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
  const dateOf = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString();
  };
  const name = (item: { id: string; name: string | null }) => item.name ?? `ID ${item.id}`;

  function movers(visit: VisitSummary) {
    return [...visit.drops, ...visit.gains]
      .toSorted((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || collator.compare(a.id, b.id))
      .slice(0, MOVERS_SHOWN);
  }

  function counts(visit: VisitSummary): string {
    return [
      visit.counts.drops ? `${plural(visit.counts.drops, "spool")} used` : null,
      visit.counts.gains ? `${plural(visit.counts.gains, "spool")} gained weight` : null,
      visit.counts.added ? `${visit.counts.added.toLocaleString()} added` : null,
      visit.counts.removed ? `${visit.counts.removed.toLocaleString()} removed` : null,
    ].filter(Boolean).join(", ") + ".";
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(visitText(history.visits, (grams) => format.weight(grams), dateOf));
      copyStatus = "Summary copied.";
    } catch {
      copyStatus = "Could not copy the summary.";
    }
  }
</script>

<div class="heading-row">
  <h2 class="section-heading" id="insights-changes-title">Since your last visit</h2>
  {#if history.visits.length}
    <ButtonRoot class="small-button" onclick={() => void copy()}>Copy summary</ButtonRoot>
  {/if}
</div>
{#if history.visits.length}
  <p class="note">
    {totals.spoolsChanged
      ? `${format.weight(totals.usedGrams)} used${totals.refilledGrams ? ` and ${format.weight(totals.refilledGrams)} added back` : ""} across ${plural(totals.spoolsChanged, "spool")}.`
      : "No spool changed weight."}
  </p>
  <div class="visits">
    {#each history.visits as visit (visit.source)}
      {@const shown = movers(visit)}
      {@const more = visit.counts.drops + visit.counts.gains - shown.length}
      <article>
        <h3>{SOURCE_LABELS[visit.source]} since {dateOf(visit.since)}</h3>
        {#if !visitHasChanges(visit)}
          <p class="note">No changes ({plural(visit.unchanged, "spool")} the same).</p>
        {:else}
          <p class="note">{counts(visit)}</p>
          <ul>
            {#each shown as change (change.id)}
              <li>
                <span class="kind">{change.delta < 0 ? "Used" : "Gained"}</span>
                <span class="spool">{name(change)}</span>
                <span class="amount">{format.weight(Math.abs(change.delta))} ({format.weight(change.before)} to {format.weight(change.after)})</span>
              </li>
            {/each}
            {#if more > 0}<li class="more">and {more.toLocaleString()} more weight changes</li>{/if}
            {#each visit.added.slice(0, MOVERS_SHOWN) as item (item.id)}
              <li><span class="kind">Added</span><span class="spool">{name(item)}</span></li>
            {/each}
            {#if visit.counts.added > MOVERS_SHOWN}<li class="more">and {(visit.counts.added - MOVERS_SHOWN).toLocaleString()} more added</li>{/if}
            {#each visit.removed.slice(0, MOVERS_SHOWN) as item (item.id)}
              <li><span class="kind">Removed</span><span class="spool">{name(item)}</span></li>
            {/each}
            {#if visit.counts.removed > MOVERS_SHOWN}<li class="more">and {(visit.counts.removed - MOVERS_SHOWN).toLocaleString()} more removed</li>{/if}
          </ul>
        {/if}
      </article>
    {/each}
  </div>
{:else}
  <p class="note">
    Load a file again to compare it with the one you used last time. Only each spool's id, name, and remaining
    weight are remembered, in this browser.
  </p>
{/if}
{#if pending.length}
  <ul class="pending">
    {#each pending as file (file.source)}
      <li>
        <strong>{SOURCE_LABELS[file.source]}:</strong>
        {file.state === "too-large"
          ? "This inventory is too large to remember, so later loads cannot be compared."
          : file.state === "first"
            ? "First file for this service in this browser. Load it again later to see what changed."
            : "Remembered. Load a newer file later to see what changed."}
      </li>
    {/each}
  </ul>
{/if}
<p class="visually-hidden" role="status">{copyStatus}</p>

<style>
  .heading-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  :global(.small-button) { min-block-size: 32px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); padding: 0 12px; color: var(--ink); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; }
  :global(.small-button:hover) { background: var(--secondary); }
  :global(.small-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .visits { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 8px; margin-block-start: 10px; }
  article { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 10px 12px; font-size: 13px; }
  h3 { margin: 0; font-size: 13px; font-weight: 700; }
  ul { display: grid; gap: 4px; margin: 8px 0 0; padding: 0; list-style: none; }
  li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; }
  .kind { color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .spool { font-weight: 600; overflow-wrap: anywhere; }
  .amount, .more { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .pending { margin-block-start: 10px; color: var(--muted); font-size: 12px; }
  .pending strong { color: var(--ink); }
</style>
