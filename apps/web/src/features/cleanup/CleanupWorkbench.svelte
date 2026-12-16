<script lang="ts">
  import { localDay } from "@spoolsync/web-shared/i18n";
  import { tr } from "../../i18n";
  import { ruleById, type CleanupProposal, type CleanupRuleId } from "@spoolsync/core/core/cleanup";
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
  import { tick, untrack } from "svelte";

  import {
    loadAcceptedCleanups,
    loadCleanupSettings,
    saveAcceptedCleanups,
    saveCleanupSettings,
  } from "./cleanup-storage";
  import {
    CleanupController,
    type CleanupFilter,
    type CleanupStore,
    type ProposalStatus,
  } from "./cleanup-controller";

  import { CLEANUP_PAGE, indexSpools, syncResults } from "./cleanup-presentation";
  import CleanupNotes from "./CleanupNotes.svelte";
  import CleanupProposalRow from "./CleanupProposalRow.svelte";
  import CleanupRules from "./CleanupRules.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

  const browserStore: CleanupStore = {
    loadSettings: loadCleanupSettings,
    saveSettings: saveCleanupSettings,
    loadAccepted: loadAcceptedCleanups,
    saveAccepted: saveAcceptedCleanups,
  };

  let {
    inventories,
    store = browserStore,
    today = () => localDay(),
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
    status = tr(on ? "app.clean.ruleOn" : "app.clean.ruleOff", { rule: ruleById(rule).label });
    revision += 1;
  }

  function decide(proposal: CleanupProposal, current: ProposalStatus, wanted: "accepted" | "rejected"): void {
    act(
      () =>
        current === wanted
          ? controller.reset([proposal.id])
          : wanted === "accepted"
            ? controller.accept([proposal.id])
            : controller.reject([proposal.id]),
      (count) =>
        current === wanted
          ? tr("app.clean.tookBack", { count })
          : tr(wanted === "accepted" ? "app.clean.accepted" : "app.clean.rejected", { count }),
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
    {tr("app.clean.lead")}
  </p>

  <CleanupRules enabled={view.enabled} onToggle={toggleRule} />

  <p class="summary" aria-live="polite">
    {#if view.counts.total}
      <strong class="headline">{tr("app.clean.summary", { count: view.counts.total, safe: view.counts.safe, review: view.counts.review })}</strong>
      <span class="detail">{tr("app.clean.decisions", { accepted: view.counts.accepted, rejected: view.counts.rejected, pending: view.counts.pending })}
      {#if view.counts.notApplicable}{tr("app.clean.notApplicable", { count: view.counts.notApplicable })}{/if}</span>
    {:else}
      {tr("app.clean.none")}
    {/if}
  </p>
  {#if view.dropped}
    <p class="note">{tr("app.clean.dropped", { count: view.dropped })}</p>
  {/if}

  <div class="toolbar">
    <ButtonRoot class="button secondary compact" disabled={!view.canAcceptSafe}
      onclick={() => act(() => controller.acceptAllSafe(), (count) => tr("app.clean.acceptedSafe", { count }))}>
      {tr("app.clean.selectSafe")}
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={view.counts.accepted + view.counts.rejected === 0}
      onclick={() => act(() => controller.clearChoices(), (count) => tr("app.clean.cleared", { count }))}>
      {tr("app.clean.clear")}
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!view.undoLabel}
      aria-label={view.undoLabel ? tr("app.clean.undoAria", { action: view.undoLabel }) : undefined}
      onclick={() => act(() => (controller.undo() ? 1 : 0), () => tr("app.clean.undone"))}>
      {tr("app.match.undo")}
    </ButtonRoot>
    <div class="filters">
    <label class="filter" for={`${ruleFilterId}-rule`}>
      {tr("app.clean.rule")}
      <select id={`${ruleFilterId}-rule`} value={view.filter.rule}
        onchange={(event) => setFilter({ rule: event.currentTarget.value as CleanupFilter["rule"] })}>
        <option value="all">{tr("app.clean.allRules")}</option>
        {#each view.enabled as rule (rule)}
          <option value={rule}>{ruleById(rule).label}</option>
        {/each}
      </select>
    </label>
    <label class="filter" for={`${ruleFilterId}-confidence`}>
      {tr("app.clean.confidence")}
      <select id={`${ruleFilterId}-confidence`} value={view.filter.confidence}
        onchange={(event) => setFilter({ confidence: event.currentTarget.value as CleanupFilter["confidence"] })}>
        <option value="all">{tr("app.clean.all")}</option>
        <option value="safe">{tr("app.clean.safe")}</option>
        <option value="review">{tr("app.clean.review")}</option>
      </select>
    </label>
    </div>
  </div>

  <CleanupNotes duplicates={view.duplicates} warnings={[]} {spools} />

  <div bind:this={list}>
    {#if view.total}
      {#each view.shown as group (group.rule)}
        <section class="rule-group" aria-labelledby={`cleanup-rule-${group.rule}`}>
          <h3 id={`cleanup-rule-${group.rule}`}>{ruleById(group.rule).label} <span class="count">({group.total})</span></h3>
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
          {tr("app.clean.more", { count: Math.min(CLEANUP_PAGE, view.total - limit), hidden: view.total - limit })}
        </ButtonRoot>
      {/if}
    {:else if view.counts.total}
      <div class="empty-row">
        <p>{tr("app.clean.noMatch")}</p>
        <ButtonRoot class="button secondary compact" onclick={() => setFilter({ rule: "all", confidence: "all" })}>{tr("app.rev.reset")}</ButtonRoot>
      </div>
    {:else}
      <p class="note">{tr("app.clean.nothing")}</p>
    {/if}
  </div>

  <CleanupNotes duplicates={[]} warnings={view.warnings} {spools} />

  {#if view.counts.accepted}
    <p class="handoff">
      {tr("app.clean.handoff", { count: view.counts.accepted })}
      <a href="#/apply">{tr("app.clean.goApply")}</a>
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
  .summary { display: grid; gap: 2px; }
  .headline { font-weight: 650; }
  .detail { color: var(--muted); font-size: 12.5px; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px 10px; margin-inline-start: auto; }
  .rule-group h3 { padding-block-end: 6px; border-block-end: 1px solid var(--line); }
  .count { color: var(--muted); font-weight: 600; }
  .filter { display: grid; gap: 4px; color: var(--muted); font-size: 12px; font-weight: 650; }
  .filter select { min-height: 36px; max-inline-size: 100%; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-block: 0.35rem; padding-inline-start: 10px; }
  .rule-group + .rule-group { margin-block-start: 14px; }
  .rule-group h3 { margin: 0 0 8px; font-size: 14px; font-weight: 700; }
  .rule-group ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .cleanup :global(.more) { margin-block-start: 12px; }
  .empty-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .empty-row p { margin: 0; color: var(--muted); font-size: 13px; }
  .handoff a { color: var(--accent-text); font-weight: 650; text-decoration: underline; text-underline-offset: 3px; }
  @media (max-width: 440px) { .cleanup { padding-inline: 14px; } .toolbar .filters { flex: 1 1 100%; margin-inline-start: 0; } .filter { flex: 1 1 9rem; } .filter select { inline-size: 100%; } }
</style>
