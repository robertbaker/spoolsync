<script lang="ts">
  import { compareGroup } from "@spoolsync/core/core/compare";
  import type { MatchSuggestion } from "@spoolsync/core/core/match";
  import {
    SOURCE_IDS,
    SOURCE_LABELS,
    type ComparableField,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import {
    buildWorkspacePlan,
    reviewCounts,
    reviewGroups,
    syncGroupTitle as groupName,
    type SelectionDirection,
  } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { isTypingTarget } from "@spoolsync/web-shared/features/keyboard-shortcuts/shortcuts";
  import { tick, untrack } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { fieldLabel, tr } from "../../i18n";
  import PreviewPager from "../apply/PreviewPager.svelte";
  import PreviewSearch from "../apply/PreviewSearch.svelte";
  import { acceptedRecordEdits } from "../cleanup/record-edits";
  import SpoolEdits from "../inventory/SpoolEdits.svelte";
  import SelectionHistoryControls from "../selection/SelectionHistoryControls.svelte";
  import { readPreferences, updatePreferences } from "../settings/preferences";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import SyncHistoryPanel from "../sync-history/SyncHistoryPanel.svelte";
  import ReviewBulkActions from "./ReviewBulkActions.svelte";
  import ReviewBulkEdit from "./ReviewBulkEdit.svelte";
  import ReviewMatches from "./ReviewMatches.svelte";
  import SyncFieldComparison from "./SyncFieldComparison.svelte";
  import SyncSampleNotice from "./SyncSampleNotice.svelte";

  let {
    session,
    targetSpool,
    onBack,
    onContinue,
    onDecisionsChange,
  }: {
    session: SyncSession;
    targetSpool: string | null;
    onBack: () => void;
    onContinue: () => void;
    /** The session is not reactive, so the shell is told when its open counts may have moved. */
    onDecisionsChange: () => void;
  } = $props();
  let revision = $state(0);
  $effect(() => {
    if (revision) untrack(onDecisionsChange);
  });
  let restoredEdits = $state(0);
  let historyMessage = $state("");
  let historyOpen = $state(false);
  let reviewHistory = $state<HTMLDivElement>();
  let search = $state("");
  let selectedId = $state("");
  let filter = $state<SyncSession["filter"]>(readPreferences().syncFilter ?? "all");
  let sampleStatus = $state("");
  let visibleGroupCount = $state(80);
  let selectionRevision = $state(0);
  let bulkEditOpen = $state(false);
  let matches = $state<ReturnType<typeof ReviewMatches>>();

  let detailsHeading = $state<HTMLHeadingElement>();
  let groupsHeading = $state<HTMLHeadingElement>();
  const review = $derived.by(() => {
    void revision;
    return reviewGroups(
      session.visibleGroups(filter),
      search,
      filter === "all" ? targetSpool : null,
    );
  });
  const groups = $derived(review.matching);
  const linkedGroup = $derived(review.linked);
  const selected = $derived(
    groups.find((group) => group.id === selectedId) ?? linkedGroup ?? groups[0] ?? null,
  );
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
    return {
      undo: session.undoLabel(),
      redo: session.redoLabel(),
      saved: session.historySave,
      steps: session.historyTimeline(),
    };
  });
  const answers = $derived.by(() => {
    void revision;
    return session.decisionCounts();
  });
  const problems = $derived.by(() => {
    void revision;
    return session.match.problems;
  });
  const filterCounts = $derived.by(() => {
    void revision;
    return {
      all: session.visibleGroups("all").length,
      open: session.visibleGroups("open").length,
      missing: session.visibleGroups("missing").length,
    };
  });
  const sourceSummary = $derived.by(() => {
    void revision;
    return session
      .loadedSources()
      .map((source) => `${SOURCE_LABELS[source]} ${session.loaded.get(source)?.spools.length ?? 0}`)
      .join(" · ");
  });
  /** Planned changes before any are left out on the Apply screen. */
  const planned = $derived.by(() => {
    void revision;
    const withChanges = [
      ...buildWorkspacePlan(
        session,
        null,
        acceptedRecordEdits(session.loaded.values()).edits,
      ).values(),
    ].filter((changes) => changes.length);
    return {
      changes: withChanges.reduce((sum, changes) => sum + changes.length, 0),
      services: withChanges.length,
    };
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
    historyMessage = tr("app.rev.returned", { position });
    await closeTimeline();
  }

  function changed(message = ""): void {
    historyMessage = message;
    revision++;
  }

  function restoreHistory(direction: SelectionDirection): boolean {
    const action = session[direction]();
    if (!action) return false;
    session.recompute();
    restoredEdits++;
    revision++;
    historyMessage = tr(direction === "undo" ? "app.rev.undid" : "app.rev.redid", { action });
    return true;
  }

  function historyShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    if (
      isTypingTarget(event.target instanceof Element ? event.target : null) ||
      document.querySelector("dialog[open]")
    )
      return;
    const key = event.key.toLowerCase();
    if (key === "z" && restoreHistory(event.shiftKey ? "redo" : "undo")) event.preventDefault();
    if (key === "y" && event.ctrlKey && !event.shiftKey && restoreHistory("redo"))
      event.preventDefault();
  }

  async function trySamples(): Promise<void> {
    sampleStatus = await tryLoadSampleInventories();
  }

  async function selectGroup(id: string): Promise<void> {
    selectedId = id;
    if (matchMedia("(max-width: 900px)").matches) {
      await tick();
      detailsHeading?.focus();
    }
  }

  function decide(suggestion: MatchSuggestion, same: boolean): void {
    const titles = suggestion.groupIds
      .map((id) => groupsById.get(id))
      .filter((group) => group !== undefined)
      .map(groupName);
    const action = tr(same ? "app.rev.act.confirm" : "app.rev.act.separate");
    const label = titles.length
      ? tr("app.rev.act.for", { action, target: titles.join(" ↔ ") })
      : action;
    session.decide(suggestion, same, label);
    session.recompute();
    selectedId = "";
    changed(label);
  }

  function searchGroups(value: string): void {
    search = value;
    visibleGroupCount = 80;
    selectedId = "";
  }

  function setFilter(next: SyncSession["filter"], persist = true): void {
    filter = next;
    visibleGroupCount = 80;
    selectedId = "";
    if (persist) updatePreferences({ syncFilter: next === "all" ? undefined : next });
  }

  async function reviewUnresolvedFields(): Promise<void> {
    setFilter(unresolvedConflictCount > 0 ? "open" : "all", false);
    searchGroups("");
    await tick();
    groupsHeading?.focus();
  }

  function resolve(field: ComparableField, index: number): void {
    if (!selected) return;
    const action = tr(index === -1 ? "app.rev.act.leave" : "app.rev.act.choose", {
      field: fieldLabel(field),
    });
    if (
      session.resolveField(
        selected,
        field,
        index,
        tr("app.rev.act.for", { action, target: groupName(selected) }),
      )
    )
      changed();
  }

  function toggleCreate(source: WritableSourceId, checked: boolean): void {
    if (!selected) return;
    session.setCreation(
      selected,
      source,
      checked,
      tr("app.rev.act.create", { service: SOURCE_LABELS[source] }),
    );
    changed();
  }
</script>

<svelte:window onkeydown={historyShortcut} />

{#if session.loaded.size < 1}
  <header>
    <h1 class="page-heading">{tr("app.page.sync")}</h1>
    <p class="page-description">{tr("app.rev.emptyDesc")}</p>
  </header>
  <section class="empty-state" aria-labelledby="sync-empty-title">
    <h2 class="section-heading" id="sync-empty-title">{tr("app.rev.emptyTitle")}</h2>
    <p>{tr("app.rev.emptyText")}</p>
    <div class="button-row">
      <ButtonRoot class="button" onclick={onBack}>{tr("app.page.loadInventories")}</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={() => void trySamples()}>
        {tr("app.load.start.trySamples")}
      </ButtonRoot>
    </div>
    {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
  </section>
{:else}
  <div class="sync-review">
    <header class="review-heading">
      <div>
        <h1 class="page-heading">
          {linkedGroup ? tr("app.page.correctSpool") : tr("app.page.reviewChanges")}
        </h1>
        {#if !linkedGroup}
          <p class="page-description">{tr("app.rev.desc")}</p>
        {/if}
      </div>
      <div class="button-row review-actions">
        <div
          class={["history-actions", !historyState.undo && !historyState.redo && "no-history"]}
          bind:this={reviewHistory}
        >
          <SelectionHistoryControls
            label={tr("app.rev.history")}
            undoText={tr("app.rev.undo")}
            redoText={tr("app.rev.redo")}
            canUndo={Boolean(historyState.undo)}
            canRedo={Boolean(historyState.redo)}
            onRestore={restoreHistory}
          />
          <ButtonRoot
            class="button secondary"
            aria-expanded={historyOpen}
            onclick={() => (historyOpen = !historyOpen)}
          >
            {tr("app.rev.viewHistory")}
          </ButtonRoot>
        </div>
        {#if linkedGroup}
          <a class="button secondary" href="#/inventory">{tr("app.load.back")}</a>
        {:else}
          <ButtonRoot class="button secondary" onclick={onBack}>{tr("app.rev.manage")}</ButtonRoot>
        {/if}
        <ButtonRoot class="button" onclick={onContinue}>{tr("app.rev.preview")}</ButtonRoot>
      </div>
    </header>
    <div class="review-history">
      <p class="history-status" role="status">{historyMessage}</p>
      {#if historyState.saved === "limited"}
        <p role="status">{tr("app.rev.savedLimited")}</p>
      {:else if historyState.saved === "unavailable"}
        <p role="status">{tr("app.rev.savedUnavailable")}</p>
      {/if}
      {#if historyOpen}
        {#key revision}
          <SyncHistoryPanel
            steps={historyState.steps}
            preview={(position) => session.previewHistory(position)}
            compare={(first, second) => session.compareHistory(first, second)}
            onRestore={returnToStep}
            onClose={closeTimeline}
          />
        {/key}
      {/if}
    </div>

    {#if !linkedGroup}
      <SyncSampleNotice loaded={session.loaded} />
    {/if}

    {#if problems.length}
      <div class="notice" role="status">
        <strong>{tr("app.rev.conflictingIds")}</strong>
        {#each problems as problem, index (index)}<p class="problem">{problem}</p>{/each}
      </div>
    {/if}

    {#if !linkedGroup && session.loaded.size > 1}
      <div class="review-bar" role="region" aria-label={tr("app.rev.jump")}>
        <nav class="review-steps" aria-label={tr("app.nav.review")}>
          <button
            type="button"
            class="review-step"
            class:done={suggestions.length === 0}
            aria-current={suggestions.length > 0 ? "step" : undefined}
            onclick={() =>
              suggestions.length ? void matches?.startReview() : void groupsHeading?.focus()
            }
          >
            <span class="step-num" aria-hidden="true">{suggestions.length === 0 ? "✓" : "1"}</span>
            <span class="step-copy">
              <strong>{tr("stepper.review.ready")}</strong>
              <span>
                {suggestions.length
                  ? tr("app.rev.possibleCount", { count: suggestions.length })
                  : tr("app.rev.complete")}
              </span>
            </span>
          </button>
          <button
            type="button"
            class="review-step"
            class:done={unresolvedConflictCount === 0}
            aria-current={
              suggestions.length === 0 && unresolvedConflictCount > 0 ? "step" : undefined
            }
            onclick={reviewUnresolvedFields}
          >
            <span class="step-num" aria-hidden="true">
              {unresolvedConflictCount === 0 ? "✓" : "2"}
            </span>
            <span class="step-copy">
              <strong>{tr("stepper.review")}</strong>
              <span>
                {unresolvedConflictCount
                  ? tr("app.rev.unresolvedCount", { count: unresolvedConflictCount })
                  : tr("app.rev.complete")}
              </span>
            </span>
          </button>
          <button
            type="button"
            class="review-step"
            aria-current={
              suggestions.length === 0 && unresolvedConflictCount === 0 ? "step" : undefined
            }
            onclick={onContinue}
          >
            <span class="step-num" aria-hidden="true">3</span>
            <span class="step-copy">
              <strong>{tr("stepper.apply")}</strong>
              <span>{tr("stepper.apply.ready")}</span>
            </span>
          </button>
        </nav>

        {#if needsReview}
          <section class="review-readiness" aria-label={tr("app.rev.remaining")}>
            <div class="review-progress-status" role="status">
              <strong>{tr("app.rev.needsReview")}</strong>
              <span>
                {#if suggestions.length}
                  {tr("app.rev.possibleCount", { count: suggestions.length })}
                {/if}
                {#if suggestions.length && unresolvedConflictCount}·{/if}
                {#if unresolvedConflictCount}
                  {tr("app.rev.unresolvedCount", { count: unresolvedConflictCount })}
                {/if}
              </span>
            </div>
            <div class="button-row review-progress-actions">
              {#if suggestions.length}
                <ButtonRoot class="button secondary" onclick={() => void matches?.startReview()}>
                  {tr("app.rev.startMatch")}
                </ButtonRoot>
              {/if}
              {#if unresolvedConflictCount}
                <ButtonRoot class="button secondary" onclick={reviewUnresolvedFields}>
                  {tr("app.rev.reviewFields")}
                </ButtonRoot>
              {/if}
            </div>
          </section>
        {:else}
          <div class="review-readiness ready" role="status">
            <strong>{tr("app.rev.complete")}</strong><span>{tr("app.rev.completeText")}</span>
          </div>
        {/if}
        {#if planned.changes}
          <div class="review-plan">
            <p aria-live="polite">
              {tr("sync.jump.changes", { changes: planned.changes, services: planned.services })}
            </p>
            <ButtonRoot class="button" onclick={onContinue}>{tr("app.rev.jump.plan")}</ButtonRoot>
          </div>
        {/if}
      </div>
    {/if}

    {#if !linkedGroup && session.loaded.size < 2}
      {@const [before, after] = tr("app.rev.single", { link: "\u0000" }).split("\u0000")}
      <div class="notice" role="status">
        {before}<a href="#/load">{tr("app.rev.single.link")}</a>{after}
      </div>
    {/if}

    {#if !linkedGroup}
      <ReviewMatches
        bind:this={matches}
        {suggestions}
        {groupsById}
        {answers}
        canUndo={Boolean(historyState.undo)}
        onDecide={decide}
        onDecideAll={decideAll}
        onResetAnswers={resetAnswers}
        onUndo={() => restoreHistory("undo")}
      />
    {/if}

    {#if !linkedGroup}
      <div class="review-toolbar section-block">
        <div class="review-count">
          <strong>{groups.length}</strong><span>{tr("app.rev.groupsNoun")}</span><span
            aria-hidden="true"
          >
            ·
          </span><span>{tr("app.rev.toReview", { count: suggestions.length })}</span><small
            class="source-summary"
          >
            {sourceSummary}
          </small>
        </div>
        <div class="review-filters">
          <label>
            <span class="sr-only">{tr("app.rev.filter")}</span>
            <select
              value={filter}
              onchange={(event) => setFilter(event.currentTarget.value as SyncSession["filter"])}
            >
              <option value="all">{tr("app.rev.filter.all")} ({filterCounts.all})</option>
              <option value="open">{tr("app.rev.filter.open")} ({filterCounts.open})</option>
              <option value="missing">
                {tr("app.rev.filter.missing")} ({filterCounts.missing})
              </option>
            </select>
          </label>
          <PreviewSearch label={tr("app.rev.search")} value={search} onSearch={searchGroups} />
        </div>
      </div>
    {/if}

    {#if !linkedGroup}
      {#if session.match.groups.length}
        <ReviewBulkActions {session} {revision} onChange={changed} />
        <ReviewBulkEdit
          {session}
          revision={revision + selectionRevision}
          bind:open={bulkEditOpen}
          {shownIds}
          {matchingIds}
          onSelection={() => selectionRevision++}
          onChange={editsChanged}
        />
      {/if}
    {/if}

    {#if groups.length}
      <div class="review-layout" class:focused={linkedGroup !== undefined}>
        {#if !linkedGroup}
          <nav class="group-list" aria-label={tr("app.rev.groupsNav")}>
            <h2 class="section-heading" tabindex="-1" bind:this={groupsHeading}>
              {tr("app.rev.spools")}
            </h2>
            <div class="review-list">
              {#each groups.slice(0, visibleGroupCount) as group (group.id)}
                {@const differences = compareGroup(group)}
                {@const conflicts = counts.conflicts.get(group.id)}
                <div class="review-item">
                  {#if bulkEditOpen}
                    <label class="bulk-select">
                      <input
                        type="checkbox"
                        checked={selectedGroups.has(group.id)}
                        onchange={(event) => toggleSelected(group.id, event.currentTarget.checked)}
                      /><span class="visually-hidden">
                        {tr("app.rev.selectFor", { name: groupName(group) })}
                      </span>
                    </label>
                  {/if}
                  <ToggleRoot
                    class={`review-row${selected?.id === group.id ? " active" : ""}`}
                    pressed={selected?.id === group.id}
                    onPressedChange={() => selectGroup(group.id)}
                  >
                    <span class="group-mark" class:conflict={Boolean(conflicts)} aria-hidden="true">
                      {conflicts ? "!" : "✓"}
                    </span>
                    <span class="group-label">
                      <strong>{groupName(group)}</strong><small>
                        {differences.length
                          ? tr("app.rev.differences", { count: differences.length })
                          : Object.keys(group.members).length === 1
                            ? tr("app.rev.singleSource")
                            : tr("app.rev.agree")}
                      </small>
                    </span>
                  </ToggleRoot>
                </div>
              {/each}
            </div>
            <PreviewPager
              count={visibleGroupCount}
              total={groups.length}
              more={tr("app.rev.more80")}
              status={tr(search.trim() ? "app.rev.pagerSearch" : "app.rev.pager", {
                shown: Math.min(visibleGroupCount, groups.length),
                total: groups.length,
              })}
              onMore={() => (visibleGroupCount += 80)}
              onAll={() => (visibleGroupCount = groups.length)}
            />
          </nav>
        {/if}

        {#if selected && selectionResolution}
          {@const memberSources = SOURCE_IDS.filter((source) => selected.members[source])}
          <section
            class="review-detail"
            aria-label={tr("app.rev.reviewName", { name: groupName(selected) })}
          >
            <div class="detail-title">
              <div>
                <h2 tabindex="-1" bind:this={detailsHeading}>{groupName(selected)}</h2>
                <p>
                  {memberSources.length > 1
                    ? tr("app.rev.linkedCount", { count: memberSources.length })
                    : SOURCE_LABELS[memberSources[0]!]}
                </p>
              </div>
            </div>
            {#if !linkedGroup}
              <ButtonRoot
                class="button secondary back-to-groups"
                onclick={() => groupsHeading?.focus()}
              >
                {tr("app.rev.backGroups")}
              </ButtonRoot>
            {/if}
            <SyncFieldComparison
              group={selected}
              resolution={selectionResolution}
              onResolve={resolve}
            />

            {#key selected}
              {#key restoredEdits}
                <SpoolEdits group={selected} {session} onChange={changed} />
              {/key}
            {/key}

            {#if session.loaded.size > 1}
              <section class="create-targets" aria-labelledby="create-targets-heading">
                <h3 id="create-targets-heading">{tr("app.rev.addTo")}</h3>
                <p>{tr("app.rev.addToHint")}</p>
                <div class="target-list">
                  {#each session.missingSources(selected) as source}
                    <label>
                      <input
                        type="checkbox"
                        checked={selectionResolution.createIn.includes(source)}
                        onchange={(event) => toggleCreate(source, event.currentTarget.checked)}
                      /><span>{SOURCE_LABELS[source]}</span>
                    </label>
                  {:else}
                    <span class="status">{tr("app.rev.noMissing")}</span>
                  {/each}
                </div>
              </section>
            {/if}
          </section>
        {/if}
      </div>
    {:else}
      <div class="empty-state" role="status">
        <p>{tr("app.rev.noMatch")}</p>
        {#if search.trim() || filter !== "all"}
          <ButtonRoot
            class="button secondary"
            onclick={() => {
              search = "";
              setFilter("all");
            }}
          >
            {tr("app.rev.reset")}
          </ButtonRoot>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .review-history {
    margin: 0;
  }
  .history-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .history-actions :global(.button) {
    min-block-size: 34px;
    padding-inline: 12px;
    font-size: 13px;
  }
  .review-history p {
    color: var(--muted);
    font-size: 13px;
  }
  .history-status:empty {
    margin: 0;
  }
  @media (min-width: 901px) and (min-height: 700px) {
    .review-layout:not(.focused) .review-detail {
      position: sticky;
      inset-block-start: 9rem;
      align-self: start;
      max-block-size: calc(100dvh - 10rem);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
  }
  .review-layout.focused {
    grid-template-columns: minmax(0, 820px);
  }
  .review-layout.focused .review-detail {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(16px, 3vw, 25px);
  }
  .review-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .review-toolbar {
    margin-block-start: 20px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 12px 16px;
    box-shadow: var(--shadow-xs);
  }
  .review-count {
    display: flex;
    gap: 8px;
    align-items: baseline;
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .review-count strong {
    color: var(--ink);
    font-size: 19px;
    font-weight: 760;
    letter-spacing: -0.02em;
  }
  .review-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 8px;
  }
  .review-filters select {
    min-block-size: 40px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.45rem;
    padding-inline-start: 12px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .review-filters select:hover {
    border-color: var(--line-strong);
  }
  .review-filters select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .notice a {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .notice a:hover {
    text-decoration-thickness: 2px;
  }
  .review-bar {
    position: sticky;
    inset-block-start: var(--app-topbar-height, 0px);
    z-index: 12;
    display: grid;
    gap: 10px;
    margin-block: 14px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--canvas) 88%, transparent);
    backdrop-filter: blur(12px) saturate(135%);
    box-shadow: var(--shadow-sm);
  }
  @media (max-height: 640px) {
    .review-bar {
      position: static;
      box-shadow: none;
    }
  }
  .review-plan {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
  }
  .review-plan p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .review-plan :global(.button) {
    min-block-size: 34px;
    padding-inline: 12px;
    font-size: 13px;
  }
  .review-steps {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .review-step {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    corner-shape: squircle;
    background: var(--paper);
    color: var(--ink);
    text-align: start;
    font: inherit;
    cursor: pointer;
  }
  .review-step:hover {
    border-color: var(--primary);
  }
  .review-step[aria-current="step"] {
    border-color: var(--primary);
    background: var(--orange-soft);
  }
  .review-step.done .step-num {
    background: color-mix(in oklab, var(--green) 16%, var(--paper));
    color: var(--green);
    border-color: color-mix(in oklab, var(--green) 40%, var(--line));
  }
  .step-num {
    display: grid;
    place-items: center;
    flex: none;
    inline-size: 26px;
    block-size: 26px;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    font-size: 12px;
    font-weight: 700;
  }
  .step-copy {
    display: grid;
    gap: 2px;
    min-inline-size: 0;
  }
  .step-copy strong {
    font-size: 13px;
  }
  .step-copy span {
    color: var(--muted);
    font-size: 12px;
  }
  .review-readiness {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    border: 1px solid color-mix(in oklab, var(--primary) 30%, var(--line));
    border-radius: 10px;
    background: var(--orange-soft);
    padding: 0.5rem 0.85rem;
  }
  .review-readiness strong {
    color: var(--orange-dark);
    font-size: 13px;
  }
  .review-progress-status {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
  }
  .review-progress-actions {
    margin: 0;
  }
  .review-progress-actions :global(.button) {
    min-block-size: 34px;
    padding-inline: 12px;
    font-size: 13px;
  }
  .review-readiness span {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }
  .review-readiness.ready {
    background: color-mix(in oklab, var(--green) 10%, var(--paper));
    border-color: color-mix(in oklab, var(--green) 35%, var(--line));
  }
  .review-readiness.ready strong {
    color: var(--green);
  }
  .detail-title p,
  .create-targets p {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  .problem {
    margin: 4px 0 0;
  }
  .source-summary {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 12px;
  }
  .review-count {
    flex-wrap: wrap;
  }
  .group-list {
    min-width: 0;
  }
  .review-item {
    display: flex;
    align-items: stretch;
  }
  .review-item > :global(.review-row) {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  .bulk-select {
    display: flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 36px;
    border-bottom: 1px solid var(--line);
    cursor: pointer;
  }
  .bulk-select input {
    inline-size: 18px;
    block-size: 18px;
    accent-color: var(--primary);
  }
  :global(.back-to-groups) {
    display: none;
  }
  @media (max-width: 760px) {
    /* Phones skip the Undo and Redo row until there is a decision to step through. */
    .history-actions.no-history :global(.button-row) {
      display: none;
    }
    .review-bar {
      position: static;
      box-shadow: none;
      gap: 6px;
      margin-block: 8px;
      padding-block: 0;
    }
    .review-steps {
      gap: 6px;
    }
    .review-step {
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 8px 10px;
    }
    .step-num {
      inline-size: 22px;
      block-size: 22px;
      font-size: 11px;
    }
    .step-copy strong {
      font-size: 12px;
      line-height: 1.25;
    }
    .step-copy span {
      display: none;
    }
    .review-readiness {
      padding: 0.4rem 0.7rem;
    }
    .review-progress-actions {
      inline-size: 100%;
    }
    .review-readiness.ready span {
      display: none;
    }
    .review-heading {
      gap: 8px;
    }
    .review-heading :global(.page-description) {
      display: none;
    }
    /* Its own row, so Manage sources and Preview plan sit side by side below it. */
    .history-actions {
      flex-basis: 100%;
      gap: 6px;
    }
    .history-actions :global(.button) {
      min-block-size: 32px;
      padding-inline: 10px;
      font-size: 12px;
    }
    .review-filters :global(input) {
      inline-size: 100%;
    }
    .review-progress-actions :global(.button) {
      flex: 1 1 auto;
    }
  }
  @media (max-width: 900px) {
    :global(.back-to-groups) {
      display: inline-flex;
    }
    .review-layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  :global(.review-row) {
    width: 100%;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .group-mark {
    display: grid;
    width: 22px;
    height: 22px;
    place-items: center;
    border: 1px solid color-mix(in oklab, var(--green) 40%, var(--line));
    border-radius: 50%;
    background: color-mix(in oklab, var(--green) 12%, var(--paper));
    color: var(--green);
    font-size: 12px;
    font-weight: 700;
  }
  .group-mark.conflict {
    border-color: color-mix(in oklab, var(--primary) 40%, var(--line));
    background: var(--orange-soft);
    color: var(--orange-dark);
  }
  :global(.review-row:has(.group-mark)) {
    padding-inline: 9px;
  }
  :global(.review-row.active) .group-mark {
    border-color: var(--accent);
  }
  .group-label {
    min-width: 0;
    display: grid;
    gap: 3px;
  }
  .group-label strong {
    overflow: hidden;
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .group-label small {
    color: var(--muted);
    font-size: 12px;
  }
  .detail-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 14px;
  }
  .detail-title h2 {
    margin: 0;
    font-size: 20px;
    letter-spacing: -0.03em;
  }
  .review-detail {
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    padding: 18px 20px;
  }
  .review-list {
    max-block-size: 32rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .create-targets {
    border-top: 1px solid var(--line);
    margin-top: 18px;
    padding-top: 16px;
  }
  .create-targets h3 {
    margin: 0;
    font-size: 14px;
  }
  .target-list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-top: 10px;
  }
  .target-list label {
    display: flex;
    min-height: 36px;
    align-items: center;
    gap: 7px;
    font-size: 13px;
  }
  @media (max-width: 600px) {
    .review-list {
      max-block-size: min(24rem, 50dvh);
    }
    .review-filters > :global(*) {
      flex: 1 1 130px;
    }
    .review-filters select {
      width: 100%;
    }
    .review-toolbar {
      align-items: stretch;
      flex-direction: column;
    }
  }
  /* Printing gives a clean record of the review: no controls, and the whole spool list. */
  @media print {
    .review-heading .button-row,
    .review-history,
    .review-bar,
    .review-filters,
    .bulk-select,
    :global(.back-to-groups) {
      display: none !important;
    }
    .review-list {
      max-block-size: none;
      overflow: visible;
    }
    .create-targets {
      break-inside: avoid;
    }
    .create-targets input {
      print-color-adjust: exact;
    }
  }
</style>
