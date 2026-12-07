<script lang="ts">
  import { omitExcluded } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, WRITABLE_SOURCE_IDS, type SourceId } from "@spoolsync/core/core/model";
  import type { PlannedChange } from "@spoolsync/core/core/compare";
  import { planSync } from "@spoolsync/core/planner";
  import { exportInventory } from "@spoolsync/core/workflow";
  import { onMount } from "svelte";

  import { createSyncSession } from "../lib/sync-session";
  import { isLocalApp, legacyLoadUrl } from "../lib/legacy-links";

  let { onBack, onLoad }: { onBack: () => void; onLoad: () => void } = $props();
  let session = $state<ReturnType<typeof createSyncSession> | null>(null);
  let revision = $state(0);
  let busy = $state(false);
  let status = $state("");
  const localApp = isLocalApp();
  const toolsUrl = legacyLoadUrl();
  let plan = $derived.by<Map<SourceId, PlannedChange[]>>(() => {
    void revision;
    if (!session) return new Map();
    return omitExcluded(
      planSync(session.match.groups, session.resolutions, session.match.suggestions, session.bulkEdits()),
      session.excluded(),
    );
  });
  let outputs = $derived([...plan.entries()].filter(([source, changes]) => WRITABLE_SOURCE_IDS.includes(source as never) && changes.length));
  let changeCount = $derived(outputs.reduce((total, [, changes]) => total + changes.length, 0));

  async function download(source: SourceId): Promise<void> {
    if (!session || busy) return;
    const loaded = session.loaded.get(source);
    const changes = plan.get(source);
    if (!loaded || !changes?.length) return;
    busy = true;
    status = `Preparing ${SOURCE_LABELS[source]} export…`;
    try {
      const result = await exportInventory(source as (typeof WRITABLE_SOURCE_IDS)[number], loaded, changes);
      const extension = result.extension ?? (result.mediaType === "text/csv" ? "csv" : "json");
      const content = result.bytes ? (result.bytes.slice().buffer as ArrayBuffer) : result.text;
      const blob = new Blob([content], { type: result.mediaType });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = `${source}-spoolsync-${new Date().toISOString().slice(0, 10)}.${extension}`;
      link.click();
      URL.revokeObjectURL(href);
      status = `Downloaded ${SOURCE_LABELS[source]} export with ${result.updated} updates and ${result.created} new spools.${result.warnings.length ? ` ${result.warnings.join(" ")}` : ""}`;
    } catch (error) {
      status = error instanceof Error ? error.message : "Could not prepare the export.";
    } finally {
      busy = false;
    }
  }

  onMount(() => { session = createSyncSession(); revision++; });
</script>

{#if !session}
  <p role="status">Preparing your plan…</p>
{:else}
  <header>
    <h1 class="page-heading">Apply changes</h1>
    <p class="page-description">Review the planned updates by service, then download the files to import. No remote service is changed from this screen.</p>
  </header>
  {#if session.match.suggestions.length}
    <div class="notice" role="status">{session.match.suggestions.length} possible matches still need an answer. They are excluded from the plan until you confirm or reject them.</div>
  {/if}
  {#if !changeCount}
    <section class="empty-state"><h2 class="section-heading">No changes to apply yet</h2><p>Load at least two inventories, resolve any conflicts, or choose a missing inventory to create a spool in.</p><button class="button" type="button" onclick={onLoad}>Load inventories</button></section>
  {:else}
    <section class="section-block" aria-labelledby="plan-heading">
      <div class="section-intro"><h2 id="plan-heading" class="section-heading">Your plan</h2><p>{changeCount} planned changes across {outputs.length} inventories. Each export preserves the source format and its service-specific fields.</p></div>
      <div class="service-actions">
        {#each outputs as [source, changes] (source)}
          {@const updates = changes.filter((change) => change.kind === "update").length}
          {@const creations = changes.length - updates}
          <article class="service-action"><div class="action-copy"><strong>{SOURCE_LABELS[source as SourceId]}</strong><p>{updates} updates · {creations} new spools</p></div><button class="button" disabled={busy} type="button" onclick={() => void download(source)}>{busy ? "Preparing…" : "Download file"}</button></article>
        {/each}
      </div>
    </section>
  {/if}
  <p class="status" role="status" aria-live="polite">{status}</p>
  <div class="bottom-actions"><button class="button secondary" type="button" onclick={onBack}>Back to review</button>{#if localApp}<a class="button secondary" href="#/tools">Open local inventory tools</a>{:else}<a class="button secondary" href={toolsUrl}>Open full service tools</a>{/if}</div>
{/if}

<style>
  .section-intro p { margin:6px 0 0; color:var(--muted); font-size:13px; line-height:1.5; }
  .action-copy { flex:1; min-width:180px; }
  .action-copy strong { font-size:14px; }
</style>
