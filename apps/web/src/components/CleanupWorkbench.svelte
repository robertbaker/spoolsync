<script lang="ts">
  import { ruleById, type CleanupProposal, type CleanupRuleId } from "@spoolsync/core/core/cleanup";
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
  import { tick, untrack } from "svelte";

  import {
    loadAcceptedCleanups,
    loadCleanupSettings,
    saveAcceptedCleanups,
    saveCleanupSettings,
  } from "~/lib/browser/storage/cleanup";
  import {
    CleanupController,
    type CleanupFilter,
    type CleanupStore,
    type ProposalStatus,
  } from "~/scripts/load/cleanup-controller";

  import { CLEANUP_PAGE, indexSpools, plural, syncResults } from "../lib/cleanup-presentation";
  import CleanupNotes from "./CleanupNotes.svelte";
  import CleanupProposalRow from "./CleanupProposalRow.svelte";
  import CleanupRules from "./CleanupRules.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";

  const browserStore: CleanupStore = {
    loadSettings: loadCleanupSettings,
    saveSettings: saveCleanupSettings,
    loadAccepted: loadAcceptedCleanups,
    saveAccepted: saveAcceptedCleanups,
  };

  let {
    inventories,
    store = browserStore,
    today = () => new Date().toISOString().slice(0, 10),
  }: {
    inventories: readonly LoadResult[];
    store?: CleanupStore;
    today?: () => string;
  } = $props();

  // The controller reads this map, not a copy, so it always sees what the screen was given.
  const results = new Map<SourceId, LoadResult>();
  syncResults(results, untrack(() => inventories));
  const controller = new CleanupController(results, untrack(() => store), untrack(() => today));
  controller.refresh();

  let revision = $state(0);
  let limit = $state(CLEANUP_PAGE);
  let status = $state("");
  let list = $state<HTMLElement>();
  const ruleFilterId = $props.id();

  $effect(() => {
    if (!syncResults(results, inventories)) return;
    controller.refresh();
    untrack(() => {
      revision += 1;
    });
  });

  interface Row {
    proposal: CleanupProposal;
    status: ProposalStatus;
  }

  const view = $derived.by(() => {
    void revision;
    const counts = controller.counts();
    const groups = controller.grouped();
    const total = groups.reduce((sum, group) => sum + group.proposals.length, 0);
    let remaining = limit;
    const shown: Array<{ rule: CleanupRuleId; total: number; rows: Row[] }> = [];
    for (const group of groups) {
      if (remaining <= 0) break;
      const rows = group.proposals.slice(0, remaining).map((proposal) => ({
        proposal,
        status: controller.status(proposal),
      }));
      remaining -= rows.length;
      shown.push({ rule: group.rule, total: group.proposals.length, rows });
    }
    return {
      counts,
      total,
      shown,
      rendered: Math.min(total, limit),
      enabled: controller.settings.enabled,
      filter: { ...controller.filter },
      dropped: controller.dropped,
      undoLabel: controller.undoLabel(),
      canAcceptSafe: controller
        .visible()
        .some(
          (proposal) =>
            proposal.applicable &&
            proposal.confidence === "safe" &&
            controller.status(proposal) === "pending",
        ),
      duplicates: counts.accepted ? controller.newDuplicates() : [],
      warnings: controller.warnings(),
    };
  });
  const spools = $derived(indexSpools(inventories));

  function act(change: () => number, done: (count: number) => string): void {
    const count = change();
    status = count ? done(count) : status;
    revision += 1;
  }

  function setFilter(patch: Partial<CleanupFilter>): void {
    controller.setFilter(patch);
    limit = CLEANUP_PAGE;
    revision += 1;
  }

  function toggleRule(rule: CleanupRuleId, on: boolean): void {
    controller.setRule(rule, on);
    limit = CLEANUP_PAGE;
    status = `${ruleById(rule).label} ${on ? "on" : "off"}.`;
    revision += 1;
  }

  function decide(proposal: CleanupProposal, current: ProposalStatus, wanted: "accepted" | "rejected"): void {
    const verb = wanted === "accepted" ? "Accepted" : "Rejected";
    act(
      () =>
        current === wanted
          ? controller.reset([proposal.id])
          : wanted === "accepted"
            ? controller.accept([proposal.id])
            : controller.reject([proposal.id]),
      (count) =>
        current === wanted ? `Took back ${plural(count, "choice")}.` : `${verb} ${plural(count, "change")}.`,
    );
  }

  async function showMore(): Promise<void> {
    const before = view.rendered;
    limit += CLEANUP_PAGE;
    revision += 1;
    await tick();
    // Keyboard users continue from the first row that was just revealed.
    list?.querySelectorAll<HTMLElement>("[data-proposal]")[before]?.focus();
  }
</script>

<div class="cleanup">
  <p class="lead">
    Finds spacing, capitalization, naming, and number problems in what you loaded. Nothing changes
    until you accept it, and accepted changes are only planned: Apply lists each one before anything
    is written.
  </p>

  <CleanupRules enabled={view.enabled} onToggle={toggleRule} />

  <p class="summary" aria-live="polite">
    {#if view.counts.total}
      {plural(view.counts.total, "suggestion")}: {view.counts.safe} safe, {view.counts.review} to review.
      {view.counts.accepted} accepted, {view.counts.rejected} rejected, {view.counts.pending} undecided.
      {#if view.counts.notApplicable}{view.counts.notApplicable} cannot be applied to their service.{/if}
    {:else}
      No suggestions.
    {/if}
  </p>
  {#if view.dropped}
    <p class="note">{plural(view.dropped, "earlier choice")} no longer matched the loaded data and {view.dropped === 1 ? "was" : "were"} dropped.</p>
  {/if}

  <div class="toolbar">
    <ButtonRoot class="button secondary compact" disabled={!view.canAcceptSafe}
      onclick={() => act(() => controller.acceptAllSafe(), (count) => `Accepted ${plural(count, "safe change")}.`)}>
      Select all safe
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={view.counts.accepted + view.counts.rejected === 0}
      onclick={() => act(() => controller.clearChoices(), (count) => `Cleared ${plural(count, "choice")}.`)}>
      Clear choices
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!view.undoLabel}
      aria-label={view.undoLabel ? `Undo ${view.undoLabel}` : undefined}
      onclick={() => act(() => (controller.undo() ? 1 : 0), () => "Undone.")}>
      Undo
    </ButtonRoot>
    <label class="filter" for={`${ruleFilterId}-rule`}>
      Rule
      <select id={`${ruleFilterId}-rule`} value={view.filter.rule}
        onchange={(event) => setFilter({ rule: event.currentTarget.value as CleanupFilter["rule"] })}>
        <option value="all">All rules</option>
        {#each view.enabled as rule (rule)}
          <option value={rule}>{ruleById(rule).label}</option>
        {/each}
      </select>
    </label>
    <label class="filter" for={`${ruleFilterId}-confidence`}>
      Confidence
      <select id={`${ruleFilterId}-confidence`} value={view.filter.confidence}
        onchange={(event) => setFilter({ confidence: event.currentTarget.value as CleanupFilter["confidence"] })}>
        <option value="all">All</option>
        <option value="safe">Safe</option>
        <option value="review">Review</option>
      </select>
    </label>
  </div>

  <CleanupNotes duplicates={view.duplicates} warnings={[]} {spools} />

  <div bind:this={list}>
    {#if view.total}
      {#each view.shown as group (group.rule)}
        <section class="rule-group" aria-labelledby={`cleanup-rule-${group.rule}`}>
          <h3 id={`cleanup-rule-${group.rule}`}>{ruleById(group.rule).label} ({group.total})</h3>
          <ul>
            {#each group.rows as row (row.proposal.id)}
              <CleanupProposalRow
                proposal={row.proposal}
                status={row.status}
                spool={spools.get(row.proposal.spoolKey)}
                onAccept={() => decide(row.proposal, row.status, "accepted")}
                onReject={() => decide(row.proposal, row.status, "rejected")}
              />
            {/each}
          </ul>
        </section>
      {/each}
      {#if view.total > limit}
        <ButtonRoot class="button secondary compact more" onclick={showMore}>
          Show {Math.min(CLEANUP_PAGE, view.total - limit)} more ({view.total - limit} not shown)
        </ButtonRoot>
      {/if}
    {:else if view.counts.total}
      <div class="empty-row">
        <p>No suggestions match these filters.</p>
        <ButtonRoot class="button secondary compact" onclick={() => setFilter({ rule: "all", confidence: "all" })}>Reset filters</ButtonRoot>
      </div>
    {:else}
      <p class="note">Nothing to clean up with the rules that are on.</p>
    {/if}
  </div>

  <CleanupNotes duplicates={[]} warnings={view.warnings} {spools} />

  {#if view.counts.accepted}
    <p class="handoff">
      {plural(view.counts.accepted, "accepted change")} will appear in the plan on Apply, where each one can still be left out.
      <a href="#/apply">Go to Apply</a>
    </p>
  {/if}
  <p class="visually-hidden" role="status" aria-live="polite">{status}</p>
</div>

<style>
  .cleanup { display: grid; gap: 14px; padding: 0 20px 20px; }
  .lead, .note, .summary, .handoff { margin: 0; font-size: 13px; line-height: 1.55; }
  .lead, .note { color: var(--muted); }
  .toolbar { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 10px; }
  .toolbar :global(.compact), .cleanup :global(.compact) { min-height: 36px; padding-inline: 12px; font-size: 12.5px; }
  .filter { display: grid; gap: 4px; color: var(--muted); font-size: 12px; font-weight: 650; }
  .filter select { min-height: 36px; max-inline-size: 100%; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 8px; }
  .rule-group + .rule-group { margin-block-start: 14px; }
  .rule-group h3 { margin: 0 0 8px; font-size: 14px; font-weight: 700; }
  .rule-group ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .cleanup :global(.more) { margin-block-start: 12px; }
  .empty-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .empty-row p { margin: 0; color: var(--muted); font-size: 13px; }
  .handoff a { color: var(--accent-text); font-weight: 650; text-decoration: underline; text-underline-offset: 3px; }
  @media (max-width: 440px) { .cleanup { padding-inline: 14px; } .filter { flex: 1 1 100%; } .filter select { inline-size: 100%; } }
</style>
