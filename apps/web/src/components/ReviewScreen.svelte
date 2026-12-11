<script lang="ts">
import { compareGroup, FIELD_LABELS, formatValue, openConflicts } from "@spoolsync/core/core/compare";
  import { SOURCE_IDS, SOURCE_LABELS, WRITABLE_SOURCE_IDS, type ComparableField } from "@spoolsync/core/core/model";
  import type { MatchSuggestion, SpoolGroup } from "@spoolsync/core/core/match";
  import { spoolKey } from "@spoolsync/core/workflow";
  import SpoolEdits from "./SpoolEdits.svelte";
  import type { SyncSession } from "~/scripts/sync/session";

  let { session, targetSpool, onBack, onContinue }: {
    session: SyncSession;
    targetSpool: string | null;
    onBack: () => void;
    onContinue: () => void;
  } = $props();
  let revision = $state(0);
  let search = $state("");
  let selectedId = $state("");
  let filter = $state<SyncSession["filter"]>("all");
  let visibleSuggestionCount = $state(8);
  let visibleGroupCount = $state(80);

  const groups = $derived.by(() => {
    void revision;
    const all = session.visibleGroups(filter);
    const needle = search.trim().toLocaleLowerCase();
    return needle ? all.filter((group) => groupName(group).toLocaleLowerCase().includes(needle)) : all;
  });
  const linkedGroup = $derived(
    targetSpool && !search && filter === "all"
      ? groups.find((group) => Object.values(group.members).some((spool) => spoolKey(spool) === targetSpool))
      : undefined,
  );
  const selected = $derived(groups.find((group) => group.id === selectedId) ?? linkedGroup ?? groups[0] ?? null);
  const suggestions = $derived.by(() => {
    void revision;
    return session.match.suggestions;
  });
  const conflictCounts = $derived.by(() => {
    void revision;
    return new Map(session.match.groups.map((group) => [
      group.id,
      openConflicts(group, session.resolutionFor(group)).length,
    ]));
  });
  const unresolvedConflictCount = $derived(conflictCounts.values().reduce((sum, count) => sum + count, 0));
  const unresolvedCount = $derived(suggestions.length + unresolvedConflictCount);

  function groupName(group: SpoolGroup): string {
    const spool = SOURCE_IDS.map((source) => group.members[source]).find(Boolean);
    if (!spool) return "Unlabelled spool";
    return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" · ") || `${spool.source} ${spool.sourceId}`;
  }

  function printable(value: unknown, field?: ComparableField): string {
    if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
    if (value === null || value === undefined || value === "") return "—";
    return field ? formatValue(field, value as never) : String(value);
  }

  function decide(suggestion: MatchSuggestion, same: boolean): void {
    session.decide(suggestion, same);
    session.recompute();
    selectedId = "";
    revision++;
  }

  function searchGroups(event: Event): void {
    search = (event.currentTarget as HTMLInputElement).value;
    visibleGroupCount = 80;
    selectedId = "";
  }

  function resolve(field: ComparableField, value: string): void {
    if (!selected) return;
    const comparison = compareGroup(selected).find((entry) => entry.field === field);
    const option = comparison?.options[Number(value)];
    if (!option && value !== "-1") return;
    session.checkpoint(`resolving ${FIELD_LABELS[field]}`);
    session.updateResolution(selected, (draft) => {
      if (option) draft.values[field] = option.value;
      else delete draft.values[field];
    });
    session.persist();
    revision++;
  }

  function toggleCreate(source: (typeof WRITABLE_SOURCE_IDS)[number], checked: boolean): void {
    if (!selected) return;
    session.checkpoint(`changing ${SOURCE_LABELS[source]} creation`);
    session.updateResolution(selected, (draft) => {
      draft.createIn = checked
        ? [...new Set([...draft.createIn, source])]
        : draft.createIn.filter((candidate) => candidate !== source);
    });
    session.persist();
    revision++;
  }

</script>

{#if session.loaded.size < 1}
  <section class="empty-state">
    <h1 class="page-heading">Sync inventories</h1>
    <p>Add sources to compare spools and review changes.</p>
    <button class="button" type="button" onclick={onBack}>Load inventories</button>
  </section>
{:else}
  <header class="review-heading">
    <div>
      <h1 class="page-heading">{linkedGroup ? "Correct spool" : "Review changes"}</h1>
      {#if !linkedGroup}
        <p class="page-description">Review matches and differences, or select a spool to correct its details.</p>
      {/if}
    </div>
    <div class="button-row">
      {#if linkedGroup}
        <a class="button secondary" href="#/inventory">Back to inventory</a>
      {:else}
        <button class="button secondary" type="button" onclick={onBack}>Manage sources</button>
      {/if}
      <button class="button" type="button" onclick={onContinue}>Preview plan</button>
    </div>
  </header>

  {#if !linkedGroup && unresolvedCount}
    <div class="review-readiness" role="status">
      <strong>{unresolvedCount} item{unresolvedCount === 1 ? "" : "s"} need attention</strong>
      <span>
        {#if suggestions.length}{suggestions.length} possible {suggestions.length === 1 ? "match remains" : "matches remain"}{/if}
        {#if suggestions.length && unresolvedConflictCount} · {/if}
        {#if unresolvedConflictCount}{unresolvedConflictCount} conflicting {unresolvedConflictCount === 1 ? "field remains" : "fields remain"}{/if}
      </span>
      <small>Confirm matches to link spools. Choose values for the field differences you want to sync.</small>
    </div>
  {:else if !linkedGroup && session.loaded.size > 1}
    <div class="review-readiness ready" role="status"><strong>Review complete</strong><span>All possible matches have an answer and conflicting fields are resolved.</span></div>
  {/if}

  {#if !linkedGroup && session.loaded.size < 2}
    <div class="notice" role="status">You can correct spool details in this inventory. <a href="#/load">Add another source</a> to compare records across inventories.</div>
  {/if}

  {#if !linkedGroup}
  <div class="review-toolbar section-block">
    <div class="review-count"><strong>{groups.length}</strong><span>spool groups</span><span aria-hidden="true">·</span><span>{suggestions.length} possible matches to review</span></div>
    <div class="review-filters">
      <label>
        <span class="sr-only">Filter spool groups</span>
        <select bind:value={filter} onchange={() => { visibleGroupCount = 80; selectedId = ""; }}>
          <option value="all">All groups</option>
          <option value="open">Unresolved fields</option>
          <option value="missing">Missing from a source</option>
        </select>
      </label>
      <label class="search-label"> <span class="sr-only">Search spool groups</span><input value={search} oninput={searchGroups} type="search" placeholder="Search spools" /></label>
    </div>
  </div>
  {/if}

  {#if !linkedGroup && suggestions.length}
    <section class="suggestions section-block" aria-labelledby="possible-matches-heading">
      <div class="section-intro"><div><h2 class="section-heading" id="possible-matches-heading">Possible matches</h2><p>These groups stay separate until you confirm they are the same spool.</p></div></div>
      {#each suggestions.slice(0, visibleSuggestionCount) as suggestion (suggestion.pair.join("|"))}
        {@const left = session.match.groups.find((group) => group.id === suggestion.groupIds[0])}
        {@const right = session.match.groups.find((group) => group.id === suggestion.groupIds[1])}
        <article class="suggestion-row">
          <div class="suggestion-names"><strong>{left ? groupName(left) : "Spool"}</strong><span aria-hidden="true">↔</span><strong>{right ? groupName(right) : "Spool"}</strong><small>{suggestion.reasons.slice(0, 3).join(" · ")}</small></div>
          <div class="button-row"><button class="button" type="button" onclick={() => decide(suggestion, true)}>Confirm match</button><button class="button secondary" type="button" onclick={() => decide(suggestion, false)}>Keep separate</button></div>
        </article>
      {/each}
      <div class="list-reveal" aria-live="polite">
        <p class="more-note">Showing {Math.min(visibleSuggestionCount, suggestions.length)} of {suggestions.length} possible matches.</p>
        {#if suggestions.length > visibleSuggestionCount}
          <div class="reveal-actions">
            <button class="button secondary" type="button" onclick={() => visibleSuggestionCount = Math.min(visibleSuggestionCount + 8, suggestions.length)}>Show 8 more</button>
            <button class="text-action" type="button" onclick={() => visibleSuggestionCount = suggestions.length}>Show all {suggestions.length}</button>
          </div>
        {/if}
      </div>
    </section>
  {/if}

  {#if groups.length}
    <div class="review-layout" class:focused={linkedGroup !== undefined}>
      {#if !linkedGroup}
      <nav class="group-list" aria-label="Spool groups">
        <h2 class="section-heading">Spools</h2>
        <div class="review-list">
          {#each groups.slice(0, visibleGroupCount) as group (group.id)}
            {@const differences = compareGroup(group)}
            {@const conflicts = conflictCounts.get(group.id)}
            <button class="review-row" class:active={selected?.id === group.id} aria-pressed={selected?.id === group.id} type="button" onclick={() => { selectedId = group.id; }}>
              <span class="group-mark" class:conflict={Boolean(conflicts)} aria-hidden="true">{conflicts ? "!" : "✓"}</span>
              <span class="group-label"><strong>{groupName(group)}</strong><small>{differences.length ? `${differences.length} differences` : Object.keys(group.members).length === 1 ? "Single source" : "Values agree"}</small></span>
            </button>
          {/each}
        </div>
        <div class="list-reveal" aria-live="polite">
          <p class="more-note">Showing {Math.min(visibleGroupCount, groups.length)} of {groups.length} spool groups{search.trim() ? " matching your search" : ""}.</p>
          {#if groups.length > visibleGroupCount}
            <div class="reveal-actions">
              <button class="button secondary" type="button" onclick={() => visibleGroupCount = Math.min(visibleGroupCount + 80, groups.length)}>Show 80 more</button>
              <button class="text-action" type="button" onclick={() => visibleGroupCount = groups.length}>Show all {groups.length}</button>
            </div>
          {/if}
        </div>
      </nav>
      {/if}

      {#if selected}
        {@const memberSources = SOURCE_IDS.filter((source) => selected.members[source])}
        <section class="review-detail" aria-label={`Review ${groupName(selected)}`}>
          <div class="detail-title"><div><h2>{groupName(selected)}</h2><p>{memberSources.length > 1 ? `${memberSources.length} linked inventories` : SOURCE_LABELS[memberSources[0]!]}</p></div></div>
          {#if memberSources.length > 1}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll wide comparisons) -->
          <div class="comparison-scroll" role="region" aria-label="Field comparison" tabindex="0"><table class="compare-table"><thead><tr><th scope="col">Field</th>{#each memberSources as source}<th scope="col">{SOURCE_LABELS[source]}</th>{/each}</tr></thead>
            <tbody>
              {#each compareGroup(selected) as comparison (comparison.field)}
                <tr class:diff={comparison.kind === "conflict"}>
                  <th scope="row">{FIELD_LABELS[comparison.field]}{comparison.kind === "conflict" ? " · choose value" : " · fill"}</th>
                  {#each memberSources as source}
                    <td>{printable(selected.members[source]?.[comparison.field], comparison.field)}</td>
                  {/each}
                </tr>
                {#if comparison.kind === "conflict"}
                  <tr class="resolution-row"><th scope="row"><label for={`resolve-${comparison.field}`}>Use for all</label></th><td colspan={memberSources.length}>
                    <select id={`resolve-${comparison.field}`} value={String(comparison.options.findIndex((option) => JSON.stringify(option.value) === JSON.stringify(session.resolutionFor(selected).values[comparison.field])))} onchange={(event) => resolve(comparison.field, event.currentTarget.value)}>
                      <option value="-1">Leave conflict unresolved</option>
                      {#each comparison.options as option, index}<option value={String(index)}>{printable(option.value, comparison.field)} — {option.sources.map((source) => SOURCE_LABELS[source]).join(", ")}</option>{/each}
                    </select>
                  </td></tr>
                {/if}
              {:else}
                <tr><td colspan={memberSources.length + 1}>Values agree across the linked records.</td></tr>
              {/each}
            </tbody>
          </table></div>
          {/if}

          {#key selected}
            <SpoolEdits group={selected} {session} />
          {/key}

          {#if session.loaded.size > 1}
          <section class="create-targets" aria-labelledby="create-targets-heading">
            <h3 id="create-targets-heading">Add this spool to</h3>
            <p>Choose a writable loaded inventory. Suggestions never merge automatically.</p>
            <div class="target-list">
              {#each WRITABLE_SOURCE_IDS.filter((source) => session.loaded.has(source) && !selected.members[source]) as source}
                <label><input type="checkbox" checked={session.resolutionFor(selected).createIn.includes(source)} onchange={(event) => toggleCreate(source, event.currentTarget.checked)} /><span>{SOURCE_LABELS[source]}</span></label>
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
        <button class="button secondary" type="button" onclick={() => { search = ""; filter = "all"; visibleGroupCount = 80; selectedId = ""; }}>Reset filters</button>
      {/if}
    </div>
  {/if}

{/if}

<style>
  .review-layout.focused { grid-template-columns:minmax(0, 820px); }
  .review-layout.focused .review-detail { background:var(--paper); border:1px solid var(--line); border-radius:12px; padding:clamp(16px, 3vw, 25px); }
  .review-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; }
  .review-toolbar { display:flex; align-items:center; justify-content:space-between; gap:14px; border-bottom:1px solid var(--line); padding-bottom:14px; }
  .review-count { display:flex; gap:8px; align-items:baseline; color:var(--muted); font-size:13px; }
  .review-count strong { color:var(--ink); font-size:19px; }
  .review-filters { display:flex; flex-wrap:wrap; gap:8px; }
  .review-filters select { min-height:40px; border:1px solid var(--line-strong); border-radius:8px; background:var(--paper); padding-inline:8px; font-size:13px; }
  .notice a { text-decoration:underline; }
  .search-label input { width:min(300px, 35vw); min-height:40px; border:1px solid var(--line-strong); border-radius:8px; background:white; padding:0 12px; }
  .section-intro { margin-bottom:10px; }
  .review-readiness { display:grid; gap:3px; border:1px solid #ead0bb; border-radius:10px; background:#fff9f4; margin-block:1rem; padding:.8rem 1rem; }
  .review-readiness strong { color:#79411f; font-size:13px; }
  .review-readiness span, .review-readiness small { color:var(--muted); font-size:12px; line-height:1.45; }
  .review-readiness.ready { background:#f4faf6; border-color:#c8e0d1; }
  .review-readiness.ready strong { color:#286042; }
  .section-intro p, .suggestion-names small, .detail-title p, .create-targets p, .more-note { margin:4px 0 0; color:var(--muted); font-size:12px; line-height:1.5; }
  .suggestion-row { display:flex; align-items:center; justify-content:space-between; gap:16px; border-top:1px solid var(--line); padding:14px 0; }
  .list-reveal { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-top:10px; }
  .reveal-actions { display:flex; align-items:center; gap:12px; }
  .reveal-actions .button { min-height:36px; padding:6px 10px; font-size:12px; }
  .text-action { border:0; background:transparent; color:var(--accent); cursor:pointer; font:inherit; font-size:12px; font-weight:650; padding:8px 4px; text-decoration:underline; text-underline-offset:3px; }
  .suggestion-names { display:grid; grid-template-columns:minmax(90px,1fr) 24px minmax(90px,1fr); align-items:center; gap:8px; font-size:13px; }
  .suggestion-names small { grid-column:1/-1; }
  .suggestion-names > span { color:var(--orange); text-align:center; }
  .group-list { min-width:0; }
  .review-row { width:100%; border:0; border-bottom:1px solid var(--line); background:transparent; color:var(--ink); cursor:pointer; text-align:left; }
  .group-mark { display:grid; width:22px; height:22px; place-items:center; border:1px solid #c8e0d1; border-radius:50%; background:#f4faf6; color:var(--green); font-size:12px; font-weight:700; }
  .group-mark.conflict { border-color:#e6b896; background:var(--orange-soft); color:var(--orange-dark); }
  .review-row:has(.group-mark) { padding-inline:9px; }
  .review-row.active .group-mark { border-color:var(--accent); }
  .group-label { min-width:0; display:grid; gap:3px; }
  .group-label strong { overflow:hidden; font-size:13px; text-overflow:ellipsis; white-space:nowrap; }
  .group-label small { color:var(--muted); font-size:12px; }
  .detail-title { display:flex; align-items:center; justify-content:space-between; padding-bottom:14px; }
  .detail-title h2 { margin:0; font-size:20px; letter-spacing:-.03em; }
  .compare-table { min-width:540px; }
  .review-detail { min-width:0; }
  .comparison-scroll { overflow-x:auto; }
  .review-list { max-block-size:32rem; overflow-y:auto; scrollbar-gutter:stable; }
  .compare-table td { min-width:100px; }
  .resolution-row th { color:var(--muted); font-size:12px; }
  .resolution-row select { width:100%; min-height:38px; border:1px solid var(--line-strong); border-radius:6px; background:white; padding:0 8px; font-size:13px; }
  .create-targets { border-top:1px solid var(--line); margin-top:18px; padding-top:16px; }
  .create-targets h3 { margin:0; font-size:14px; }
  .target-list { display:flex; flex-wrap:wrap; gap:8px 16px; margin-top:10px; }
  .target-list label { display:flex; min-height:36px; align-items:center; gap:7px; font-size:13px; }
  @media(max-width:600px) { .review-list { max-block-size:14rem; } .review-filters > * { flex:1 1 130px; } .review-filters select { width:100%; } .review-toolbar, .suggestion-row { align-items:stretch; flex-direction:column; } .review-count { flex-wrap:wrap; } .search-label input { width:100%; } .suggestion-names { grid-template-columns:minmax(0,1fr) 20px minmax(0,1fr); } .suggestion-row .button-row .button { flex:1; } .list-reveal { align-items:flex-start; flex-direction:column; } }
</style>
