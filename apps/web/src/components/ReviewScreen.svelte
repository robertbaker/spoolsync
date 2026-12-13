<script lang="ts">
  import { tr } from "../lib/i18n";
  import { tick } from "svelte";
  import { compareGroup, FIELD_LABELS } from "@spoolsync/core/core/compare";
  import { SOURCE_IDS, SOURCE_LABELS, type ComparableField, type WritableSourceId } from "@spoolsync/core/core/model";
  import type { MatchSuggestion } from "@spoolsync/core/core/match";
  import { acceptedRecordEdits } from "../lib/cleanup-record-edits";
  import { buildWorkspacePlan, reviewCounts, reviewGroups, syncGroupTitle as groupName, type SelectionDirection } from "@spoolsync/core/workflow";
  import PreviewPager from "./PreviewPager.svelte";
  import PreviewSearch from "./PreviewSearch.svelte";
  import ReviewBulkActions from "./ReviewBulkActions.svelte";
  import ReviewBulkEdit from "./ReviewBulkEdit.svelte";
  import ReviewJumpBar from "./ReviewJumpBar.svelte";
  import ReviewMatches from "./ReviewMatches.svelte";
  import SyncSampleNotice from "./SyncSampleNotice.svelte";
  import SyncFieldComparison from "./SyncFieldComparison.svelte";
  import SpoolEdits from "./SpoolEdits.svelte";
  import SelectionHistoryControls from "./SelectionHistoryControls.svelte";
  import SyncHistoryPanel from "./SyncHistoryPanel.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";
  import type { SyncSession } from "~/scripts/sync/session";

  let { session, targetSpool, onBack, onContinue }: {
    session: SyncSession;
    targetSpool: string | null;
    onBack: () => void;
    onContinue: () => void;
  } = $props();
  let revision = $state(0);
  let restoredEdits = $state(0);
  let historyMessage = $state("");
  let historyOpen = $state(false);
  let reviewHistory = $state<HTMLDivElement>();
  let search = $state("");
  let selectedId = $state("");
  let filter = $state<SyncSession["filter"]>("all");
  let visibleGroupCount = $state(80);
  let selectionRevision = $state(0);
  let bulkEditOpen = $state(false);
  let matches = $state<ReturnType<typeof ReviewMatches>>();

  let detailsHeading = $state<HTMLHeadingElement>();
  let groupsHeading = $state<HTMLHeadingElement>();
  const review = $derived.by(() => {
    void revision;
    return reviewGroups(session.visibleGroups(filter), search, filter === "all" ? targetSpool : null);
  });
  const groups = $derived(review.matching);
  const linkedGroup = $derived(review.linked);
  const selected = $derived(groups.find((group) => group.id === selectedId) ?? linkedGroup ?? groups[0] ?? null);
  const selectionResolution = $derived.by(() => {
    void revision;
    return selected ? session.resolutionFor(selected) : undefined;
  });
  const suggestions = $derived.by(() => {
    void revision;
    return session.match.suggestions;
  });
  const counts = $derived.by(() => {
    void revision;
    return reviewCounts(session);
  });
  const unresolvedConflictCount = $derived(counts.conflictCount);
  const needsReview = $derived(counts.suggestionCount > 0 || unresolvedConflictCount > 0);
  const groupsById = $derived.by(() => {
    void revision;
    return new Map(session.match.groups.map((group) => [group.id, group]));
  });
  const historyState = $derived.by(() => {
    void revision;
    return { undo: session.undoLabel(), redo: session.redoLabel(), saved: session.historySave, steps: session.historyTimeline() };
  });
  const answers = $derived.by(() => {
    void revision;
    return session.decisionCounts();
  });
  const problems = $derived.by(() => {
    void revision;
    return session.match.problems;
  });
  const sourceSummary = $derived.by(() => {
    void revision;
    return session.loadedSources().map((source) => `${SOURCE_LABELS[source]} ${session.loaded.get(source)?.spools.length ?? 0}`).join(" · ");
  });
  /** Planned changes before any are left out on the Apply screen, for the jump bar. */
  const planned = $derived.by(() => {
    void revision;
    const withChanges = [...buildWorkspacePlan(session, null, acceptedRecordEdits(session.loaded.values()).edits).values()].filter((changes) => changes.length);
    return { changes: withChanges.reduce((sum, changes) => sum + changes.length, 0), services: withChanges.length };
  });
  const shownIds = $derived(groups.slice(0, visibleGroupCount).map((group) => group.id));
  const matchingIds = $derived(groups.map((group) => group.id));
  const selectedGroups = $derived.by(() => {
    void revision;
    void selectionRevision;
    return new Set(session.selected());
  });

  function decideAll(same: boolean): number {
    const count = session.decideAll(same);
    session.recompute();
    selectedId = "";
    changed();
    return count;
  }

  function resetAnswers(): number {
    const count = session.resetDecisions();
    session.recompute();
    selectedId = "";
    changed();
    return count;
  }

  /** A bulk edit can change values the per-spool form shows, so that form is drawn again. */
  function editsChanged(): void {
    restoredEdits++;
    changed();
  }

  function toggleSelected(id: string, on: boolean): void {
    session.setSelected([id], on);
    selectionRevision++;
  }

  async function closeTimeline(): Promise<void> {
    historyOpen = false;
    await tick();
    reviewHistory?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus();
  }

  async function returnToStep(position: number): Promise<void> {
    if (!session.restoreHistoryPosition(position)) return;
    restoredEdits++;
    revision++;
    historyMessage = `Returned to step ${position}.`;
    await closeTimeline();
  }

  function changed(): void {
    historyMessage = "";
    revision++;
  }

  function restoreHistory(direction: SelectionDirection): boolean {
    const action = session[direction]();
    if (!action) return false;
    session.recompute();
    restoredEdits++;
    revision++;
    historyMessage = `${direction === "undo" ? "Undid" : "Redid"} ${action}.`;
    return true;
  }

  function historyShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest(".sync-review") ||
      !target.matches('button, select, input[type="checkbox"]')) return;
    const key = event.key.toLowerCase();
    if (key === "z" && restoreHistory(event.shiftKey ? "redo" : "undo")) event.preventDefault();
    if (key === "y" && event.ctrlKey && !event.shiftKey && restoreHistory("redo")) event.preventDefault();
  }

  async function selectGroup(id: string): Promise<void> {
    selectedId = id;
    if (matchMedia("(max-width: 760px)").matches) {
      await tick();
      detailsHeading?.focus();
    }
  }

  function decide(suggestion: MatchSuggestion, same: boolean): void {
    const titles = suggestion.groupIds.map((id) => groupsById.get(id)).filter((group) => group !== undefined).map(groupName);
    const action = same ? "confirming a match" : "keeping spools separate";
    session.decide(suggestion, same, titles.length ? `${action} for ${titles.join(" ↔ ")}` : action);
    session.recompute();
    selectedId = "";
    changed();
  }

  function searchGroups(value: string): void {
    search = value;
    visibleGroupCount = 80;
    selectedId = "";
  }

  async function reviewUnresolvedFields(): Promise<void> {
    filter = "open";
    searchGroups("");
    await tick();
    groupsHeading?.focus();
  }

  function resolve(field: ComparableField, index: number): void {
    if (!selected) return;
    const action = index === -1 ? `leaving ${FIELD_LABELS[field]} unresolved` : `choosing ${FIELD_LABELS[field]}`;
    if (session.resolveField(selected, field, index, `${action} for ${groupName(selected)}`)) changed();
  }

  function toggleCreate(source: WritableSourceId, checked: boolean): void {
    if (!selected) return;
    session.setCreation(selected, source, checked, `changing ${SOURCE_LABELS[source]} creation`);
    changed();
  }
</script>

<svelte:window onkeydown={historyShortcut} />

{#if session.loaded.size < 1}
  <header>
    <h1 class="page-heading">{tr("app.page.sync")}</h1>
    <p class="page-description">Compare matched spools, resolve conflicts, and stage edits.</p>
  </header>
  <section class="empty-state" aria-labelledby="sync-empty-title">
    <h2 class="section-heading" id="sync-empty-title">Load an inventory to get started</h2>
    <p>Add one or more sources to compare spools, resolve differences, and prepare updates.</p>
    <ButtonRoot class="button" onclick={onBack}>Load inventories</ButtonRoot>
  </section>
{:else}
  <div class="sync-review">
  <header class="review-heading">
    <div>
      <h1 class="page-heading">{linkedGroup ? tr("app.page.correctSpool") : tr("app.page.reviewChanges")}</h1>
      {#if !linkedGroup}
        <p class="page-description">Review matches and differences, or select a spool to correct its details.</p>
      {/if}
    </div>
    <div class="button-row">
      {#if linkedGroup}
        <a class="button secondary" href="#/inventory">Back to inventory</a>
      {:else}
        <ButtonRoot class="button secondary" onclick={onBack}>Manage sources</ButtonRoot>
      {/if}
      <ButtonRoot class="button" onclick={onContinue}>Preview plan</ButtonRoot>
    </div>
  </header>
  <div class="review-history" bind:this={reviewHistory}>
    <div class="history-actions">
    <SelectionHistoryControls label="Sync history" undoText="Undo Sync change" redoText="Redo Sync change"
      canUndo={Boolean(historyState.undo)} canRedo={Boolean(historyState.redo)} onRestore={restoreHistory} />
    <ButtonRoot class="button secondary" aria-expanded={historyOpen} onclick={() => historyOpen = !historyOpen}>View Sync decision history</ButtonRoot>
    </div>
    <p class="history-status" role="status">{historyMessage}</p>
    {#if historyState.saved === "limited"}
      <p role="status">The browser saved only the most recent history. Keep this tab open to use older steps.</p>
    {:else if historyState.saved === "unavailable"}
      <p role="status">The browser couldn’t save undo and redo. Keep this tab open to use the history.</p>
    {/if}
    {#if historyOpen}
      {#key revision}
        <SyncHistoryPanel steps={historyState.steps} preview={(position) => session.previewHistory(position)}
          onRestore={returnToStep} onClose={closeTimeline} />
      {/key}
    {/if}
  </div>

  {#if !linkedGroup}
    <SyncSampleNotice loaded={session.loaded} />
  {/if}

  {#if problems.length}
    <div class="notice" role="status">
      <strong>Conflicting IDs</strong>
      {#each problems as problem, index (index)}<p class="problem">{problem}</p>{/each}
    </div>
  {/if}

  {#if !linkedGroup && needsReview}
    <section class="review-readiness" aria-label="Remaining review">
      <div class="review-progress-status" role="status">
        <strong>Needs review</strong>
        <span>
          {#if suggestions.length}{suggestions.length} possible {suggestions.length === 1 ? "match" : "matches"}{/if}
          {#if suggestions.length && unresolvedConflictCount} · {/if}
          {#if unresolvedConflictCount}{unresolvedConflictCount} unresolved {unresolvedConflictCount === 1 ? "field" : "fields"}{/if}
        </span>
      </div>
      <div class="button-row review-progress-actions">
        {#if suggestions.length}
          <ButtonRoot class="button secondary" onclick={() => void matches?.startReview()}>Start match review</ButtonRoot>
        {/if}
        {#if unresolvedConflictCount}
          <ButtonRoot class="button secondary" onclick={reviewUnresolvedFields}>Review unresolved fields</ButtonRoot>
        {/if}
      </div>
    </section>
  {:else if !linkedGroup && session.loaded.size > 1}
    <div class="review-readiness ready" role="status"><strong>Review complete</strong><span>All possible matches have an answer and conflicting fields are resolved.</span></div>
  {/if}

  {#if !linkedGroup && session.loaded.size < 2}
    <div class="notice" role="status">You can correct spool details in this inventory. <a href="#/load">Add another source</a> to compare records across inventories.</div>
  {/if}

  {#if !linkedGroup}
  <div class="review-toolbar section-block">
    <div class="review-count"><strong>{groups.length}</strong><span>spool groups</span><span aria-hidden="true">·</span><span>{suggestions.length} possible matches to review</span><small class="source-summary">{sourceSummary}</small></div>
    <div class="review-filters">
      <label>
        <span class="sr-only">Filter spool groups</span>
        <select bind:value={filter} onchange={() => { visibleGroupCount = 80; selectedId = ""; }}>
          <option value="all">All groups</option>
          <option value="open">Unresolved fields</option>
          <option value="missing">Missing from a source</option>
        </select>
      </label>
      <PreviewSearch label="Search spool groups" value={search} onSearch={searchGroups} />
    </div>
  </div>
  {/if}

  {#if !linkedGroup}
    <ReviewMatches bind:this={matches} {suggestions} {groupsById} {answers} canUndo={Boolean(historyState.undo)}
      onDecide={decide} onDecideAll={decideAll} onResetAnswers={resetAnswers} onUndo={() => restoreHistory("undo")} />
    {#if session.match.groups.length}
      <ReviewBulkActions {session} {revision} onChange={changed} />
      <ReviewBulkEdit {session} revision={revision + selectionRevision} bind:open={bulkEditOpen} {shownIds} {matchingIds}
        onSelection={() => selectionRevision++} onChange={editsChanged} />
    {/if}
  {/if}

  {#if groups.length}
    <div class="review-layout" class:focused={linkedGroup !== undefined}>
      {#if !linkedGroup}
      <nav class="group-list" aria-label="Spool groups">
        <h2 class="section-heading" tabindex="-1" bind:this={groupsHeading}>Spools</h2>
        <div class="review-list">
          {#each groups.slice(0, visibleGroupCount) as group (group.id)}
            {@const differences = compareGroup(group)}
            {@const conflicts = counts.conflicts.get(group.id)}
            <div class="review-item">
              {#if bulkEditOpen}
                <label class="bulk-select"><input type="checkbox" checked={selectedGroups.has(group.id)}
                  onchange={(event) => toggleSelected(group.id, event.currentTarget.checked)} /><span class="visually-hidden">Select {groupName(group)} for bulk edit</span></label>
              {/if}
              <ToggleRoot class={`review-row${selected?.id === group.id ? " active" : ""}`} pressed={selected?.id === group.id} onPressedChange={() => selectGroup(group.id)}>
                <span class="group-mark" class:conflict={Boolean(conflicts)} aria-hidden="true">{conflicts ? "!" : "✓"}</span>
                <span class="group-label"><strong>{groupName(group)}</strong><small>{differences.length ? `${differences.length} differences` : Object.keys(group.members).length === 1 ? "Single source" : "Values agree"}</small></span>
              </ToggleRoot>
            </div>
          {/each}
        </div>
        <PreviewPager count={visibleGroupCount} total={groups.length} label="spool groups" more="Show 80 more"
          suffix={search.trim() ? " matching your search" : ""} onMore={() => visibleGroupCount += 80}
          onAll={() => visibleGroupCount = groups.length} />
      </nav>
      {/if}

      {#if selected && selectionResolution}
        {@const memberSources = SOURCE_IDS.filter((source) => selected.members[source])}
        <section class="review-detail" aria-label={`Review ${groupName(selected)}`}>
          <div class="detail-title"><div><h2 tabindex="-1" bind:this={detailsHeading}>{groupName(selected)}</h2><p>{memberSources.length > 1 ? `${memberSources.length} linked inventories` : SOURCE_LABELS[memberSources[0]!]}</p></div></div>
          {#if !linkedGroup}<ButtonRoot class="button secondary back-to-groups" onclick={() => groupsHeading?.focus()}>Back to spool groups</ButtonRoot>{/if}
          <SyncFieldComparison group={selected} resolution={selectionResolution} onResolve={resolve} />

          {#key selected}
            {#key restoredEdits}
              <SpoolEdits group={selected} {session} onChange={changed} />
            {/key}
          {/key}

          {#if session.loaded.size > 1}
          <section class="create-targets" aria-labelledby="create-targets-heading">
            <h3 id="create-targets-heading">Add this spool to</h3>
            <p>Choose a writable loaded inventory. Suggestions never merge automatically.</p>
            <div class="target-list">
              {#each session.missingSources(selected) as source}
                <label><input type="checkbox" checked={selectionResolution.createIn.includes(source)} onchange={(event) => toggleCreate(source, event.currentTarget.checked)} /><span>{SOURCE_LABELS[source]}</span></label>
              {:else}
                <span class="status">No missing writable inventory for this spool.</span>
              {/each}
            </div>
          </section>
          {/if}
        </section>
      {/if}
    </div>
  {:else}
    <div class="empty-state" role="status">
      <p>No spool groups match this search.</p>
      {#if search.trim() || filter !== "all"}
        <ButtonRoot class="button secondary" onclick={() => { search = ""; filter = "all"; visibleGroupCount = 80; selectedId = ""; }}>Reset filters</ButtonRoot>
      {/if}
    </div>
  {/if}

  {#if !linkedGroup}
    <ReviewJumpBar pending={suggestions.length} changes={planned.changes} services={planned.services}
      onReviewMatches={() => void matches?.startReview()} onReviewPlan={onContinue} />
  {/if}

  </div>
{/if}

<style>
  .review-history { margin-block: 12px; }
  .history-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .review-history p { color: var(--muted); font-size: 13px; }
  .history-status:empty { margin: 0; }
  .review-layout.focused { grid-template-columns:minmax(0, 820px); }
  .review-layout.focused .review-detail { background:var(--paper); border:1px solid var(--line); border-radius:12px; padding:clamp(16px, 3vw, 25px); }
  .review-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; }
  .review-toolbar { display:flex; align-items:center; justify-content:space-between; gap:14px; border-bottom:1px solid var(--line); padding-bottom:14px; }
  .review-count { display:flex; gap:8px; align-items:baseline; color:var(--muted); font-size:13px; }
  .review-count strong { color:var(--ink); font-size:19px; }
  .review-filters { display:flex; flex-wrap:wrap; gap:8px; }
  .review-filters select { min-height:40px; border:1px solid var(--line-strong); border-radius:8px; background:var(--paper); padding-inline:8px; font-size:13px; }
  .notice a { text-decoration:underline; }
  .review-readiness { display:grid; gap:3px; border:1px solid color-mix(in oklab, var(--primary) 30%, var(--line)); border-radius:10px; background:var(--orange-soft); margin-block:1rem; padding:.85rem 1rem; }
  .review-readiness strong { color:var(--orange-dark); font-size:13px; }
  .review-progress-status { display:grid; gap:3px; }
  .review-progress-actions { margin-block-start:8px; }
  .review-readiness span { color:var(--muted); font-size:12px; line-height:1.45; }
  .review-readiness.ready { background:color-mix(in oklab, var(--green) 10%, var(--paper)); border-color:color-mix(in oklab, var(--green) 35%, var(--line)); }
  .review-readiness.ready strong { color:var(--green); }
  .detail-title p, .create-targets p { margin:4px 0 0; color:var(--muted); font-size:12px; line-height:1.5; }
  .problem { margin:4px 0 0; }
  .source-summary { flex-basis:100%; color:var(--muted); font-size:12px; }
  .review-count { flex-wrap:wrap; }
  .group-list { min-width:0; }
  .review-item { display:flex; align-items:stretch; }
  .review-item > :global(.review-row) { flex:1 1 auto; min-inline-size:0; }
  .bulk-select { display:flex; align-items:center; justify-content:center; min-inline-size:36px; border-bottom:1px solid var(--line); cursor:pointer; }
  .bulk-select input { inline-size:18px; block-size:18px; accent-color:var(--orange); }
  :global(.back-to-groups) { display:none; }
  @media(max-width:900px) { :global(.back-to-groups) { display:inline-flex; } .review-layout { grid-template-columns:minmax(0, 1fr); } }
  :global(.review-row) { width:100%; border:0; border-bottom:1px solid var(--line); background:transparent; color:var(--ink); cursor:pointer; text-align:left; }
  .group-mark { display:grid; width:22px; height:22px; place-items:center; border:1px solid color-mix(in oklab, var(--green) 40%, var(--line)); border-radius:50%; background:color-mix(in oklab, var(--green) 12%, var(--paper)); color:var(--green); font-size:12px; font-weight:700; }
  .group-mark.conflict { border-color:color-mix(in oklab, var(--primary) 40%, var(--line)); background:var(--orange-soft); color:var(--orange-dark); }
  :global(.review-row:has(.group-mark)) { padding-inline:9px; }
  :global(.review-row.active) .group-mark { border-color:var(--accent); }
  .group-label { min-width:0; display:grid; gap:3px; }
  .group-label strong { overflow:hidden; font-size:13px; text-overflow:ellipsis; white-space:nowrap; }
  .group-label small { color:var(--muted); font-size:12px; }
  .detail-title { display:flex; align-items:center; justify-content:space-between; padding-bottom:14px; }
  .detail-title h2 { margin:0; font-size:20px; letter-spacing:-.03em; }
  .review-detail { min-width:0; }
  .review-list { max-block-size:32rem; overflow-y:auto; scrollbar-gutter:stable; }
  .create-targets { border-top:1px solid var(--line); margin-top:18px; padding-top:16px; }
  .create-targets h3 { margin:0; font-size:14px; }
  .target-list { display:flex; flex-wrap:wrap; gap:8px 16px; margin-top:10px; }
  .target-list label { display:flex; min-height:36px; align-items:center; gap:7px; font-size:13px; }
  @media(max-width:600px) { .review-list { max-block-size:14rem; } .review-filters > * { flex:1 1 130px; } .review-filters select { width:100%; } .review-toolbar { align-items:stretch; flex-direction:column; } }
  /* Printing gives a clean record of the review: no controls, and the whole spool list. */
  @media print {
    .review-heading .button-row, .review-history, .review-filters, .bulk-select, :global(.back-to-groups) { display:none !important; }
    .review-list { max-block-size:none; overflow:visible; }
    .review-readiness, .create-targets { break-inside:avoid; }
    .create-targets input { print-color-adjust:exact; }
  }
</style>
