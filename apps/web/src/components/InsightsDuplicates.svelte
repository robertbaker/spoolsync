<script lang="ts">
  import { tr } from "../lib/i18n";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import type { DuplicateGroup } from "@spoolsync/core/workflow";

  import { spoolLabel } from "../lib/insights-panels";
  import type { ChartFormat } from "../lib/insights-charts";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { groups, spoolCount, format, onShow }: {
    groups: readonly DuplicateGroup[];
    spoolCount: number;
    format: ChartFormat;
    onShow: () => void;
  } = $props();

  const MAX_GROUPS = 8;
  let showAll = $state(false);
  const shown = $derived(showAll ? groups : groups.slice(0, MAX_GROUPS));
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
        <p class="group-title">{tr("app.ins.groupTitle", { service: SOURCE_LABELS[group.source], spool: spoolLabel(group.spools[0]!), count: group.spools.length })}</p>
        <ul class="members">
          {#each group.spools as spool (spool.sourceId)}
            <li>
              {[tr("app.ins.id", { id: spool.sourceId }), spool.remainingWeight === null ? null : tr("app.ins.left", { weight: format.weight(spool.remainingWeight) }), spool.purchasedOn ? tr("app.ins.bought", { date: spool.purchasedOn }) : null].filter(Boolean).join(", ")}
            </li>
          {/each}
        </ul>
        <p class="why">{tr("app.ins.why", { reasons: group.reasons.join("; ") })}</p>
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
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .groups { display: grid; gap: 8px; margin: 10px 0 0; padding: 0; list-style: none; }
  .groups > li { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 10px 12px; font-size: 13px; }
  .group-title { margin: 0; font-weight: 650; overflow-wrap: anywhere; }
  .members { margin: 4px 0 0; padding-inline-start: 1.2rem; color: var(--muted); }
  .why { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
  :global(.text-button) { border: 0; background: none; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; text-decoration: underline; text-underline-offset: 3px; }
  :global(.text-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
