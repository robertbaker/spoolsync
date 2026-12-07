<script lang="ts">
  import { compareGroup, FIELD_LABELS, formatValue } from "@spoolsync/core/core/compare";
  import { SOURCE_IDS, SOURCE_LABELS, WRITABLE_SOURCE_IDS, type ComparableField } from "@spoolsync/core/core/model";
  import type { MatchSuggestion, SpoolGroup } from "@spoolsync/core/core/match";
  import { onMount } from "svelte";

  import { createSyncSession } from "../lib/sync-session";

  let { onBack, onContinue }: { onBack: () => void; onContinue: () => void } = $props();
  let session = $state<ReturnType<typeof createSyncSession> | null>(null);
  let revision = $state(0);
  let search = $state("");
  let selectedId = $state("");
  let visibleSuggestionCount = $state(8);
  let visibleGroupCount = $state(80);

  const groups = $derived.by(() => {
    void revision;
    const all = session?.visibleGroups() ?? [];
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return all;
    return all.filter((group) => groupName(group).toLocaleLowerCase().includes(needle));
  });
  const selected = $derived(groups.find((group) => group.id === selectedId) ?? groups[0] ?? null);
  const suggestions = $derived.by(() => {
    void revision;
    return session?.match.suggestions ?? [];
  });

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
    if (!session) return;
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
    if (!session || !selected) return;
    const comparison = compareGroup(selected).find((entry) => entry.field === field);
    const option = comparison?.options[Number(value)];
    if (!option) return;
    session.checkpoint(`resolving ${FIELD_LABELS[field]}`);
    session.updateResolution(selected, (draft) => { draft.values[field] = option.value; });
    session.persist();
    revision++;
  }

  function toggleCreate(source: (typeof WRITABLE_SOURCE_IDS)[number], checked: boolean): void {
    if (!session || !selected) return;
    session.checkpoint(`changing ${SOURCE_LABELS[source]} creation`);
    session.updateResolution(selected, (draft) => {
      draft.createIn = checked
        ? [...new Set([...draft.createIn, source])]
        : draft.createIn.filter((candidate) => candidate !== source);
    });
    session.persist();
    revision++;
  }

  onMount(() => {
    session = createSyncSession();
    selectedId = session.match.groups[0]?.id ?? "";
    revision++;
  });
</script>

{#if !session}
  <p role="status">Opening your review…</p>
{:else if session.loaded.size < 1}
  <section class="empty-state">
    <h1 class="page-heading">Review changes</h1>
    <p>Load an inventory before reviewing matches and differences.</p>
    <button class="button" type="button" onclick={onBack}>Load inventories</button>
  </section>
{:else}
  <header>
    <h1 class="page-heading">Review changes</h1>
    <p class="page-description">Confirm possible matches, resolve differences, and choose where missing spools should be added.</p>
  </header>

  {#if session.loaded.size < 2}
    <div class="notice" role="status">Load at least two inventories to compare spools. You can still review this inventory and continue to exports.</div>
  {/if}

  <div class="review-toolbar section-block">
    <div class="review-count"><strong>{groups.length}</strong><span>spool groups</span><span aria-hidden="true">·</span><span>{suggestions.length} possible matches to review</span></div>
    <label class="search-label"> <span class="sr-only">Search spool groups</span><input value={search} oninput={searchGroups} type="search" placeholder="Search spools" /></label>
  </div>

  {#if suggestions.length}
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
    <div class="review-layout">
      <nav class="group-list" aria-label="Spool groups">
        <h2 class="section-heading">Spools</h2>
        <div class="review-list">
          {#each groups.slice(0, visibleGroupCount) as group (group.id)}
            {@const differences = compareGroup(group)}
            <button class="review-row" class:active={selected?.id === group.id} type="button" onclick={() => { selectedId = group.id; }}>
              <span class="group-mark" aria-hidden="true">{differences.some((item) => item.kind === "conflict") ? "!" : "✓"}</span>
              <span class="group-label"><strong>{groupName(group)}</strong><small>{differences.length ? `${differences.length} differences` : "Matches"}</small></span>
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

      {#if selected}
        <section class="review-detail" aria-label={`Review ${groupName(selected)}`}>
          <div class="detail-title"><div><h2>{groupName(selected)}</h2><p>{Object.keys(selected.members).length} linked inventories</p></div></div>
          <table class="compare-table"><thead><tr><th>Field</th>{#each SOURCE_IDS.filter((source) => selected.members[source]) as source}<th>{SOURCE_LABELS[source]}</th>{/each}</tr></thead>
            <tbody>
              {#each compareGroup(selected) as comparison (comparison.field)}
                <tr class:diff={comparison.kind === "conflict"}>
                  <th scope="row">{FIELD_LABELS[comparison.field]}{comparison.kind === "conflict" ? " · choose value" : " · fill"}</th>
                  {#each SOURCE_IDS.filter((source) => selected.members[source]) as source}
                    <td>{printable(selected.members[source]?.[comparison.field], comparison.field)}</td>
                  {/each}
                </tr>
                {#if comparison.kind === "conflict"}
                  <tr class="resolution-row"><th scope="row"><label for={`resolve-${comparison.field}`}>Use for all</label></th><td colspan={Object.keys(selected.members).length}>
                    <select id={`resolve-${comparison.field}`} value={String(comparison.options.findIndex((option) => JSON.stringify(option.value) === JSON.stringify(session?.resolutionFor(selected).values[comparison.field])))} onchange={(event) => resolve(comparison.field, event.currentTarget.value)}>
                      <option value="-1">Leave conflict unresolved</option>
                      {#each comparison.options as option, index}<option value={String(index)}>{printable(option.value, comparison.field)} — {option.sources.map((source) => SOURCE_LABELS[source]).join(", ")}</option>{/each}
                    </select>
                  </td></tr>
                {/if}
              {:else}
                <tr><td colspan={SOURCE_IDS.filter((source) => selected.members[source]).length + 1}>Values agree across the loaded inventories.</td></tr>
              {/each}
            </tbody>
          </table>

          <section class="create-targets" aria-labelledby="create-targets-heading">
            <h3 id="create-targets-heading">Add this spool to</h3>
            <p>Choose a writable loaded inventory. Suggestions never merge automatically.</p>
            <div class="target-list">
              {#each WRITABLE_SOURCE_IDS.filter((source) => session?.loaded.has(source) && !selected.members[source]) as source}
                <label><input type="checkbox" checked={session.resolutionFor(selected).createIn.includes(source)} onchange={(event) => toggleCreate(source, event.currentTarget.checked)} /><span>{SOURCE_LABELS[source]}</span></label>
              {:else}
                <span class="status">No missing writable inventory for this spool.</span>
              {/each}
            </div>
          </section>
        </section>
      {/if}
    </div>
  {:else}
    <p class="empty-state">No spool groups match this search.</p>
  {/if}

  <div class="bottom-actions"><button class="button secondary" type="button" onclick={onBack}>Back to load</button><button class="button" type="button" onclick={onContinue}>Continue to apply <span aria-hidden="true">→</span></button></div>
{/if}

<style>
  .review-toolbar { display:flex; align-items:center; justify-content:space-between; gap:14px; border-bottom:1px solid var(--line); padding-bottom:14px; }
  .review-count { display:flex; gap:8px; align-items:baseline; color:var(--muted); font-size:13px; }
  .review-count strong { color:var(--ink); font-size:19px; }
  .search-label input { width:min(300px, 35vw); min-height:40px; border:1px solid var(--line); border-radius:8px; background:white; padding:0 12px; }
  .section-intro { margin-bottom:10px; }
  .section-intro p, .suggestion-names small, .detail-title p, .create-targets p, .more-note { margin:4px 0 0; color:var(--muted); font-size:12px; line-height:1.5; }
  .suggestion-row { display:flex; align-items:center; justify-content:space-between; gap:16px; border-top:1px solid var(--line); padding:14px 0; }
  .list-reveal { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-top:10px; }
  .reveal-actions { display:flex; align-items:center; gap:12px; }
  .reveal-actions .button { min-height:36px; padding:6px 10px; font-size:12px; }
  .text-action { border:0; background:transparent; color:var(--orange-dark); cursor:pointer; font:inherit; font-size:12px; font-weight:650; padding:8px 4px; }
  .suggestion-names { display:grid; grid-template-columns:minmax(90px,1fr) 24px minmax(90px,1fr); align-items:center; gap:8px; font-size:13px; }
  .suggestion-names small { grid-column:1/-1; }
  .suggestion-names > span { color:var(--orange); text-align:center; }
  .group-list { min-width:0; }
  .review-row { width:100%; border:0; border-bottom:1px solid var(--line); background:transparent; color:var(--ink); cursor:pointer; text-align:left; }
  .group-mark { display:grid; width:20px; height:20px; place-items:center; border:1px solid #d4d4d4; border-radius:50%; color:var(--green); font-size:12px; }
  .review-row:has(.group-mark) { padding-inline:9px; }
  .review-row.active .group-mark { border-color:var(--orange); color:var(--orange-dark); }
  .group-label { min-width:0; display:grid; gap:4px; }
  .group-label strong { overflow:hidden; font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
  .group-label small { color:var(--muted); font-size:11px; }
  .detail-title { display:flex; align-items:center; justify-content:space-between; padding-bottom:14px; }
  .detail-title h2 { margin:0; font-size:20px; letter-spacing:-.03em; }
  .compare-table { min-width:540px; }
  .review-detail { overflow-x:auto; }
  .compare-table td { min-width:100px; }
  .resolution-row th { color:var(--muted); font-size:12px; }
  .resolution-row select { width:100%; min-height:36px; border:1px solid var(--line); border-radius:6px; background:white; padding:0 8px; font-size:12px; }
  .create-targets { border-top:1px solid var(--line); margin-top:18px; padding-top:16px; }
  .create-targets h3 { margin:0; font-size:14px; }
  .target-list { display:flex; flex-wrap:wrap; gap:8px 16px; margin-top:10px; }
  .target-list label { display:flex; min-height:36px; align-items:center; gap:7px; font-size:13px; }
  @media(max-width:600px) { .review-toolbar, .suggestion-row { align-items:stretch; flex-direction:column; } .review-count { flex-wrap:wrap; } .search-label input { width:100%; } .suggestion-names { grid-template-columns:minmax(0,1fr) 20px minmax(0,1fr); } .suggestion-row .button-row .button { flex:1; } .list-reveal { align-items:flex-start; flex-direction:column; } }
</style>
