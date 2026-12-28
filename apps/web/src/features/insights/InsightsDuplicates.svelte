<script lang="ts">
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { markDifferent, spoolKey, type DuplicateGroup } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { loadMatchDecisions, saveMatchDecisions } from "../review/match-decision-storage";
  import { announceChange } from "../sources/load-state";
  import type { ChartFormat } from "./charts";
  import { spoolLabel } from "./panels";

  let {
    groups,
    spoolCount,
    format,
    onShow,
  }: {
    groups: readonly DuplicateGroup[];
    spoolCount: number;
    format: ChartFormat;
    onShow: () => void;
  } = $props();

  const MAX_GROUPS = 8;
  let showAll = $state(false);
  const shown = $derived(showAll ? groups : groups.slice(0, MAX_GROUPS));

  function markGroupDifferent(group: DuplicateGroup): void {
    const [first, second] = group.spools;
    if (!first || !second) return;
    saveMatchDecisions(markDifferent(loadMatchDecisions(), spoolKey(first), spoolKey(second)));
    announceChange();
  }
</script>

<h2 class="section-heading" id="insights-duplicates-title">{tr("app.ins.chip.duplicates")}</h2>
{#if groups.length}
  <p class="note">
    {tr("app.ins.dup.summary", { groups: groups.length, spools: spoolCount })}
  </p>
  <ButtonRoot class="text-button" onclick={onShow}>{tr("app.ins.dup.list")}</ButtonRoot>
  <ul class="groups" aria-labelledby="insights-duplicates-title">
    {#each shown as group (group.id)}
      <li>
        <p class="group-title">
          {#if group.spools[0]}
            <a
              class="group-link"
              href={`#/review?spool=${encodeURIComponent(spoolKey(group.spools[0]))}`}
            >
              {tr("app.ins.groupTitle", {
                service: SOURCE_LABELS[group.source],
                spool: spoolLabel(group.spools[0]),
                count: group.spools.length,
              })}
            </a>
          {/if}
        </p>
        <ul class="members">
          {#each group.spools as spool (spool.sourceId)}
            <li>
              {[
                tr("app.ins.id", { id: spool.sourceId }),
                spool.remainingWeight === null
                  ? null
                  : tr("app.ins.left", { weight: format.weight(spool.remainingWeight) }),
                spool.purchasedOn ? tr("app.ins.bought", { date: spool.purchasedOn }) : null,
              ]
                .filter(Boolean)
                .join(", ")}
            </li>
          {/each}
        </ul>
        <p class="why">{tr("app.ins.why", { reasons: group.reasons.join("; ") })}</p>
        {#if group.spools.length >= 2}
          <div class="group-actions">
            <ButtonRoot
              class="button outline"
              aria-label={`${tr("app.match.different")}: ${group.spools[0] ? spoolLabel(group.spools[0]) : ""}`}
              onclick={() => markGroupDifferent(group)}
            >
              {tr("app.match.different")}
            </ButtonRoot>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  {#if groups.length > MAX_GROUPS}
    <ButtonRoot class="text-button" onclick={() => (showAll = !showAll)}>
      {showAll ? tr("app.ins.dup.fewer") : tr("app.ins.dup.all", { count: groups.length })}
    </ButtonRoot>
  {/if}
{:else}
  <p class="note">{tr("app.ins.dup.none")}</p>
{/if}

<style>
  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .groups {
    display: grid;
    gap: 10px;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
  }
  .groups > li {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 12px 15px;
    font-size: 13px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .groups > li:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .group-title {
    margin: 0;
    color: var(--ink);
    font-weight: 680;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  .group-link {
    color: inherit;
    text-decoration: none;
  }
  .group-link:hover {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .group-link:focus-visible {
    outline: none;
    border-radius: 4px;
    box-shadow: 0 0 0 3px var(--ring);
  }
  .members {
    margin: 6px 0 0;
    padding-inline-start: 1.2rem;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .why {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }
  .group-actions {
    margin-block-start: 10px;
  }
  :global(.text-button) {
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    font-weight: 660;
    padding: 6px 4px;
    min-block-size: 32px;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  :global(.text-button:hover) {
    text-decoration-thickness: 2px;
  }
  :global(.text-button:focus-visible) {
    outline: none;
    box-shadow: 0 0 0 3px var(--ring);
  }
</style>
