<script lang="ts">
  import { omitExcluded, openConflicts } from "@spoolsync/core/core/compare";
  import {
    SOURCE_LABELS,
    isWritableSource,
    type ApplyLogEntry,
    type CommonSpool,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import type { PlannedChange } from "@spoolsync/core/core/compare";
  import { planSync } from "@spoolsync/core/planner";
  import type { SyncSession } from "~/scripts/sync/session";
  import {
    buildRollback,
    exportInventory,
    planHealthCorrections,
    serializeRollback,
    type CorrectableHealthIssue,
    type HealthCorrection,
    type RollbackDocument,
  } from "@spoolsync/core/workflow";
  import { onMount } from "svelte";

  import { ApplyController, type RollbackHook } from "~/scripts/sync/apply-controller";
  import { createApplyServices } from "~/scripts/sync/apply-services";
  import { invalidateApiInventory } from "~/lib/browser/storage/invalidate";
  import { clearLoadResult, saveLoadResult } from "~/lib/browser/storage";
  import { readPreferences, updatePreferences } from "~/lib/preferences";
  import { isLocalApp, legacyLoadUrl } from "../lib/legacy-links";
  import type { HealthBatchSnapshot, HistoryDirection, StagedHealthFix } from "../lib/health-batch";
  import BulkHealthFixes from "./BulkHealthFixes.svelte";
  import PlanDetails from "./PlanDetails.svelte";

  let { session, healthBatch, correctionOptions, onStageHealthFix, onRemoveHealthFix, onRestoreHealthBatch, onBack, onInventoryRefresh }: {
    session: SyncSession;
    healthBatch: HealthBatchSnapshot | null;
    correctionOptions?: ReadonlyMap<CorrectableHealthIssue, CommonSpool[]>;
    onStageHealthFix: (correction: HealthCorrection, editingId: number | null) => boolean;
    onRemoveHealthFix: (id: number) => void;
    onRestoreHealthBatch: (direction: HistoryDirection) => readonly StagedHealthFix[];
    onBack: () => void;
    onInventoryRefresh: (appliedSession: SyncSession) => void;
  } = $props();
  const healthCorrections = $derived(healthBatch?.fixes ?? null);
  let revision = $state(0);
  let selectionRevision = $state(0);
  let busy = $state(false);
  let healthFixEditorOpen = $state(false);
  const applyDisabled = $derived(busy || healthFixEditorOpen);
  let status = $state("");
  let applyStatus = $state<HTMLDivElement>();
  let rollbackBeforeWrite = $state(true);
  let controller = $state<ApplyController | null>(null);
  let writeLogs = $state<ApplyLogEntry[]>([]);
  const healthExcluded = new Set<string>();
  const localApp = isLocalApp();
  const toolsUrl = legacyLoadUrl();
  const fullPlan = $derived.by(() => {
    void revision;
    if (healthCorrections) return planHealthCorrections([...session.loaded.values()], healthCorrections);
    return planSync(session.match.groups, session.resolutions, session.match.suggestions, session.bulkEdits());
  });
  const excluded = $derived.by(() => {
    void selectionRevision;
    return new Set(healthCorrections ? healthExcluded : session.excluded());
  });
  const plan = $derived(omitExcluded(fullPlan, excluded));
  const outputs = $derived([...fullPlan].filter(
    (entry): entry is [WritableSourceId, PlannedChange[]] => isWritableSource(entry[0]) && entry[1].length > 0,
  ));
  const includedOutputs = $derived(outputs.filter(([source]) => plan.get(source)?.length));
  const changeCount = $derived(includedOutputs.reduce((total, [source]) => total + (plan.get(source)?.length ?? 0), 0));
  const spoolmanViaApi = $derived.by(() => {
    void revision;
    return localApp && session.loaded.get("spoolman")?.origin === "api";
  });
  const apiSpoolmanChanges = $derived(spoolmanViaApi ? (plan.get("spoolman") ?? []) : []);
  const unresolvedSuggestions = $derived.by(() => {
    void revision;
    return session.match.suggestions.length;
  });
  const unresolvedConflicts = $derived.by(() => {
    void revision;
    return session.match.groups.reduce(
      (count, group) => count + openConflicts(group, session.resolutionFor(group)).length,
      0,
    );
  });

  function selectChange(key: string, include: boolean, description: string): void {
    if (busy) return;
    if (healthCorrections) {
      if (include) healthExcluded.delete(key);
      else healthExcluded.add(key);
      selectionRevision++;
      return;
    }
    if (session.setExcluded(key, !include, `${include ? "including" : "excluding"} ${description}`)) {
      selectionRevision++;
    }
  }

  function saveRollbackFile(rollback: RollbackDocument): void {
    const stamp = rollback.createdAt.replace(/[:.]/g, "-").replace(/Z$/, "");
    const url = URL.createObjectURL(
      new Blob([serializeRollback(rollback)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `spoolsync-rollback-${rollback.source}-${stamp}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const rollbackHook: RollbackHook = {
    enabled: () => readPreferences().rollbackBeforeApply !== false,
    build: (source, changes, target) => buildRollback(source, changes, { target, now: new Date() }),
    save: saveRollbackFile,
  };

  async function download(source: WritableSourceId): Promise<void> {
    if (applyDisabled) return;
    const loaded = session.loaded.get(source);
    const changes = plan.get(source);
    if (!loaded || !changes?.length) return;
    busy = true;
    status = `Preparing ${SOURCE_LABELS[source]} export…`;
    try {
      const result = await exportInventory(source, loaded, changes);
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

  async function applyToSpoolman(): Promise<void> {
    if (!controller || !applyStatus || !apiSpoolmanChanges.length || applyDisabled) return;
    const previousLogs = controller.logs.get("spoolman");
    busy = true;
    try {
      await controller.run("spoolman", apiSpoolmanChanges, applyStatus);
      const result = controller.logs.get("spoolman");
      if (result && result !== previousLogs) {
        writeLogs = result;
        applyStatus?.replaceChildren();
      }
    } finally {
      busy = false;
      revision++;
    }
  }

  function setRollbackBeforeWrite(enabled: boolean): void {
    rollbackBeforeWrite = enabled;
    updatePreferences({ rollbackBeforeApply: enabled ? undefined : false });
  }

  onMount(() => {
    rollbackBeforeWrite = readPreferences().rollbackBeforeApply !== false;
    controller = new ApplyController(
      createApplyServices(),
      {
        loaded: session.loaded,
        onApplied() {
          session.recompute();
          revision++;
          onInventoryRefresh(session);
        },
        invalidate: invalidateApiInventory,
      },
      (inventory) => {
        if (!saveLoadResult(inventory)) {
          clearLoadResult(inventory.source);
          invalidateApiInventory(inventory.source);
          throw new Error("Spoolman was updated, but its refreshed inventory could not be saved. Reload Spoolman before applying again.");
        }
      },
      undefined,
      undefined,
      rollbackHook,
    );
    revision++;
  });
</script>

{#if !session}
  <p role="status">Preparing your plan…</p>
{:else}
  <header>
    <h1 class="page-heading">{healthCorrections ? "Preview health fixes" : "Apply changes"}</h1>
    {#if healthCorrections}
      <p class="page-description">Check the old and new values before downloading or writing changes.</p>
    {:else}
      <p class="page-description">Review the changes for each source before downloading an updated export or confirming a Spoolman write.</p>
    {/if}
  </header>
  {#if healthBatch && correctionOptions}
    <BulkHealthFixes
      options={correctionOptions}
      batch={healthBatch}
      disabled={busy}
      onStage={onStageHealthFix}
      onRemove={onRemoveHealthFix}
      onRestore={onRestoreHealthBatch}
      onEditingChange={(open) => healthFixEditorOpen = open}
    />
  {/if}
  {#if !healthCorrections && (unresolvedSuggestions || unresolvedConflicts)}
    <div class="notice" role="status">
      <strong>Review decisions are still open.</strong>
      {#if unresolvedSuggestions}{unresolvedSuggestions} possible {unresolvedSuggestions === 1 ? "match remains" : "matches remain"} separate. {/if}
      {#if unresolvedConflicts}{unresolvedConflicts} conflicting {unresolvedConflicts === 1 ? "field still needs a choice" : "fields still need a choice"}. {/if}
      Return to Review to resolve them, or inspect the changes prepared below.
    </div>
  {/if}
  {#if !outputs.length}
    <section class="empty-state">
      <h2 class="section-heading">{healthCorrections ? "No pending health fixes" : "No changes to apply yet"}</h2>
      {#if !healthCorrections}
        <p>Stage a correction, resolve a field difference, or choose a source to add a missing spool.</p>
      {/if}
    </section>
  {:else}
    <section class="section-block" aria-labelledby="plan-heading">
      <div class="section-intro">
        <h2 id="plan-heading" class="section-heading">Your plan</h2>
        <p role="status">
          {#if changeCount}
            {changeCount} {changeCount === 1 ? "spool" : "spools"} to {healthCorrections ? "update" : "update or add"} across {includedOutputs.length} {includedOutputs.length === 1 ? "source" : "sources"}.
          {:else}
            Choose at least one change to write or export.
          {/if}
        </p>
      </div>
      <div class="service-actions">
        {#each outputs as [source, changes] (source)}
          {@const selectedChanges = plan.get(source) ?? []}
          {@const updates = selectedChanges.filter((change) => change.kind === "update").length}
          {@const creations = selectedChanges.length - updates}
          <article class="service-action">
            <div class="action-copy">
              <strong>{SOURCE_LABELS[source]}</strong>
              <p>{updates} {updates === 1 ? "update" : "updates"}{#if !healthCorrections} · {creations} {creations === 1 ? "new spool" : "new spools"}{/if}</p>
            </div>
            {#if source === "spoolman" && spoolmanViaApi}
              <button class="button write-button" disabled={applyDisabled || !selectedChanges.length} type="button" onclick={() => void applyToSpoolman()}>{busy ? "Applying…" : "Write to Spoolman"}</button>
            {:else}
              <button class="button" disabled={applyDisabled || !selectedChanges.length} type="button" onclick={() => void download(source)}>{busy ? "Preparing…" : "Download file"}</button>
            {/if}
            <PlanDetails sourceLabel={SOURCE_LABELS[source]} {changes} {excluded} disabled={busy} onSelection={selectChange} startOpen={Boolean(healthCorrections)} />
          </article>
        {/each}
      </div>
      {#if apiSpoolmanChanges.length}
        <section class="remote-apply" aria-labelledby="spoolman-apply-heading">
          <div>
            <h3 id="spoolman-apply-heading">Spoolman safety</h3>
            <p>Writes go directly from this browser. Test the saved connection first and keep its CORS origin current.</p>
          </div>
          <label class="rollback-option">
            <input type="checkbox" checked={rollbackBeforeWrite} disabled={busy} onchange={(event) => setRollbackBeforeWrite(event.currentTarget.checked)} />
            <span><strong>Download a rollback file before writing</strong><small>Recommended. If the download cannot start, Spoolman will not be changed.</small></span>
          </label>
        </section>
      {/if}
    </section>
  {/if}
  <div bind:this={applyStatus} class="apply-status" aria-live="polite"></div>
  {#if writeLogs.length}
    <section class="apply-results" aria-labelledby="apply-results-heading">
      <h2 id="apply-results-heading">Spoolman write results</h2>
      <ul>
        {#each writeLogs as entry, index (`${entry.groupId}-${index}`)}
          <li class:failed={ !entry.ok }><span aria-hidden="true">{entry.ok ? "✓" : "!"}</span><span>{entry.message}</span></li>
        {/each}
      </ul>
    </section>
  {/if}
  <p class="status" role="status" aria-live="polite">{status}</p>
  <div class="bottom-actions">
    <button class="button secondary" type="button" disabled={busy} onclick={onBack}>{healthCorrections ? "Back to health" : "Back to review"}</button>
    {#if !healthCorrections}
      {#if localApp}<a class="button secondary" href="#/tools">Open local inventory tools</a>{:else}<a class="button secondary" href={toolsUrl}>Open full service tools</a>{/if}
    {/if}
  </div>
{/if}

<style>
  .section-intro p { margin:6px 0 0; color:var(--muted); font-size:13px; line-height:1.5; }
  .action-copy { flex:1; min-width:180px; }
  .action-copy strong { font-size:14px; }
  .write-button { background:#a4411c; color:white; }
  .write-button:hover:not(:disabled) { background:#813214; }
  .remote-apply { align-items:center; background:#fff8f3; border:1px solid #ecd3c2; border-radius:12px; display:flex; flex-wrap:wrap; gap:1rem; justify-content:space-between; margin-block-start:1rem; padding:1rem; }
  .remote-apply h3 { font-size:14px; margin:0; }
  .remote-apply p { color:var(--muted); font-size:12px; line-height:1.5; margin:.25rem 0 0; }
  .rollback-option { align-items:flex-start; display:flex; gap:.6rem; max-width:420px; }
  .rollback-option input { accent-color:var(--orange); margin-block-start:.15rem; }
  .rollback-option span { display:grid; gap:.2rem; }
  .rollback-option strong { font-size:12px; }
  .rollback-option small { color:var(--muted); font-size:11px; line-height:1.4; }
  .apply-status:not(:empty) { margin-block-start:1rem; }
  .apply-results { border-block-start:1px solid var(--line); margin-block-start:1.4rem; padding-block-start:1rem; }
  .apply-results h2 { font-size:15px; margin:0; }
  .apply-results ul { display:grid; gap:.45rem; list-style:none; margin:.8rem 0 0; padding:0; }
  .apply-results li { align-items:start; color:#236b48; display:flex; font-size:13px; gap:.55rem; }
  .apply-results li.failed { color:#9c3028; }
</style>
