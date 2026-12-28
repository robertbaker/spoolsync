<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import {
    visitHasChanges,
    visitText,
    visitTotals,
    type VisitSummary,
  } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trDate } from "../../i18n";
  import type { ChartFormat } from "./charts";
  import type { InsightsHistory } from "./history";

  let { history, format }: { history: InsightsHistory; format: ChartFormat } = $props();

  const MOVERS_SHOWN = 5;
  const collator = new Intl.Collator(undefined, { numeric: true });
  let copyStatus = $state("");

  const pending = $derived(history.files.filter((file) => file.state !== "compared"));
  const totals = $derived(visitTotals(history.visits));
  const dateOf = (iso: string) => trDate(iso) || iso;
  const name = (item: { id: string; name: string | null }) =>
    item.name ?? tr("app.ins.id", { id: item.id });

  function movers(visit: VisitSummary) {
    return [...visit.drops, ...visit.gains]
      .toSorted((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || collator.compare(a.id, b.id))
      .slice(0, MOVERS_SHOWN);
  }

  function counts(visit: VisitSummary): string {
    return (
      [
        visit.counts.drops ? tr("app.ins.changes.drops", { count: visit.counts.drops }) : null,
        visit.counts.gains ? tr("app.ins.changes.gains", { count: visit.counts.gains }) : null,
        visit.counts.added ? tr("app.ins.changes.added", { count: visit.counts.added }) : null,
        visit.counts.removed
          ? tr("app.ins.changes.removed", { count: visit.counts.removed })
          : null,
      ]
        .filter(Boolean)
        .join(", ") + "."
    );
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(
        visitText(history.visits, (grams) => format.weight(grams), dateOf),
      );
      copyStatus = tr("app.ins.changes.copied");
    } catch {
      copyStatus = tr("app.ins.changes.copyFailed");
    }
  }
</script>

<div class="heading-row">
  <h2 class="section-heading" id="insights-changes-title">{tr("app.ins.changes.title")}</h2>
  {#if history.visits.length}
    <ButtonRoot class="small-button" onclick={() => void copy()}>
      {tr("app.ins.changes.copy")}
    </ButtonRoot>
  {/if}
</div>
{#if history.visits.length}
  <p class="note">
    {totals.spoolsChanged
      ? totals.refilledGrams
        ? tr("app.ins.changes.usedAdded", {
            weight: format.weight(totals.usedGrams),
            added: format.weight(totals.refilledGrams),
            count: totals.spoolsChanged,
          })
        : tr("app.ins.changes.used", {
            weight: format.weight(totals.usedGrams),
            count: totals.spoolsChanged,
          })
      : tr("app.ins.changes.noChange")}
  </p>
  <div class="visits">
    {#each history.visits as visit (visit.source)}
      {@const shown = movers(visit)}
      {@const more = visit.counts.drops + visit.counts.gains - shown.length}
      <article>
        <h3>
          {tr("app.ins.changes.since", {
            service: SOURCE_LABELS[visit.source],
            date: dateOf(visit.since),
          })}
        </h3>
        {#if !visitHasChanges(visit)}
          <p class="note">{tr("app.ins.changes.same", { count: visit.unchanged })}</p>
        {:else}
          <p class="note">{counts(visit)}</p>
          <ul>
            {#each shown as change (change.id)}
              <li>
                <span class="kind">
                  {change.delta < 0
                    ? tr("app.ins.changes.usedKind")
                    : tr("app.ins.changes.gainedKind")}
                </span>
                <span class="spool">{name(change)}</span>
                <span class="amount">
                  {tr("app.ins.changes.fromTo", {
                    change: format.weight(Math.abs(change.delta)),
                    before: format.weight(change.before),
                    after: format.weight(change.after),
                  })}
                </span>
              </li>
            {/each}
            {#if more > 0}
              <li class="more">{tr("app.ins.changes.moreWeight", { count: more })}</li>
            {/if}
            {#each visit.added.slice(0, MOVERS_SHOWN) as item (item.id)}
              <li>
                <span class="kind">{tr("app.ins.changes.addedKind")}</span><span class="spool">
                  {name(item)}
                </span>
              </li>
            {/each}
            {#if visit.counts.added > MOVERS_SHOWN}
              <li class="more">
                {tr("app.ins.changes.moreAdded", { count: visit.counts.added - MOVERS_SHOWN })}
              </li>
            {/if}
            {#each visit.removed.slice(0, MOVERS_SHOWN) as item (item.id)}
              <li>
                <span class="kind">{tr("app.ins.changes.removedKind")}</span><span class="spool">
                  {name(item)}
                </span>
              </li>
            {/each}
            {#if visit.counts.removed > MOVERS_SHOWN}
              <li class="more">
                {tr("app.ins.changes.moreRemoved", { count: visit.counts.removed - MOVERS_SHOWN })}
              </li>
            {/if}
          </ul>
        {/if}
      </article>
    {/each}
  </div>
{:else}
  <p class="note">
    {tr("app.ins.changes.hint")}
  </p>
{/if}
{#if pending.length}
  <ul class="pending">
    {#each pending as file (file.source)}
      <li>
        <strong>{SOURCE_LABELS[file.source]}:</strong>
        {file.state === "too-large"
          ? tr("app.ins.changes.tooLarge")
          : file.state === "first"
            ? tr("app.ins.changes.first")
            : tr("app.ins.changes.remembered")}
      </li>
    {/each}
  </ul>
{/if}
<p class="visually-hidden" role="status">{copyStatus}</p>

<style>
  .heading-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  }
  :global(.small-button) {
    min-block-size: 32px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding: 0 12px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  :global(.small-button:hover) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }
  :global(.small-button:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .visits {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
    gap: 12px;
    margin-block-start: 12px;
  }
  article {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 13px 15px;
    font-size: 13px;
    box-shadow: var(--shadow-xs);
  }
  h3 {
    margin: 0;
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .kind {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    padding: 1px 7px;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .spool {
    color: var(--ink);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .amount,
  .more {
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .pending {
    margin-block-start: 12px;
    color: var(--muted);
    font-size: 12.5px;
  }
  .pending strong {
    color: var(--ink);
  }
</style>
