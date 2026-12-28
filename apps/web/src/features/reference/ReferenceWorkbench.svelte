<script lang="ts">
  import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
  import {
    correctionReport,
    referenceCsv,
    type ReferenceIO,
    type ReferencePolicy as Policy,
    type ReferenceFilter,
  } from "@spoolsync/core/core/reference";
  import type { MessageKey } from "@spoolsync/web-shared/i18n";
  import { onDestroy, tick, untrack } from "svelte";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { tr as t } from "../../i18n";
  import { indexSpools, spoolLabel, syncResults } from "../cleanup/cleanup-presentation";
  import {
    FILTERS,
    ReferenceController,
    type ReferenceSnapshots,
    type ReferenceStore,
  } from "./reference-controller";
  import { browserReferenceIO } from "./reference-io";
  import { REFERENCE_PAGE } from "./reference-presentation";
  import {
    clearReferenceCache,
    loadAcceptedReferences,
    loadReferenceCache,
    loadReferenceCatalog,
    loadReferenceChoices,
    loadReferenceRuledOut,
    loadReferenceSettings,
    saveAcceptedReferences,
    saveReferenceCacheEntry,
    saveReferenceChoices,
    saveReferenceRuledOut,
    saveReferenceSettings,
    touchReferenceCache,
  } from "./reference-storage";
  import ReferenceCard from "./ReferenceCard.svelte";
  import ReferenceCatalogInfo from "./ReferenceCatalogInfo.svelte";
  import ReferenceColorFinder from "./ReferenceColorFinder.svelte";
  import ReferencePolicy from "./ReferencePolicy.svelte";
  import ReferenceSource, { type SourceMessage } from "./ReferenceSource.svelte";
  import { createSnapshotSource } from "./snapshot-source";

  const browserStore: ReferenceStore = {
    loadSettings: loadReferenceSettings,
    saveSettings: saveReferenceSettings,
    loadAccepted: loadAcceptedReferences,
    saveAccepted: saveAcceptedReferences,
    loadChoices: loadReferenceChoices,
    saveChoices: saveReferenceChoices,
    loadRuledOut: loadReferenceRuledOut,
    saveRuledOut: saveReferenceRuledOut,
    loadCache: loadReferenceCache,
    loadCatalog: loadReferenceCatalog,
    saveCache: saveReferenceCacheEntry,
    touchCache: touchReferenceCache,
    clearCache: clearReferenceCache,
  };

  let {
    inventories,
    store = browserStore,
    io = browserReferenceIO,
    snapshots = createSnapshotSource(),
  }: {
    inventories: readonly LoadResult[];
    store?: ReferenceStore;
    io?: ReferenceIO;
    snapshots?: ReferenceSnapshots | null;
  } = $props();

  // The controller reads this map, not a copy, so it always sees what the screen was given.
  const results = new Map<SourceId, LoadResult>();
  syncResults(
    results,
    untrack(() => inventories),
  );
  const controller = new ReferenceController(
    results,
    untrack(() => store),
    untrack(() => io),
    untrack(() => snapshots),
  );
  controller.refresh();

  let revision = $state(0);
  let limit = $state(REFERENCE_PAGE);
  let message = $state<SourceMessage | null>(null);
  let status = $state("");
  let list = $state<HTMLElement>();

  $effect(() => {
    if (!syncResults(results, inventories)) return;
    controller.refresh();
    untrack(() => {
      revision += 1;
    });
  });

  // A fetch still running when the screen closes is stopped; its answer, if any, is ignored.
  onDestroy(() => controller.cancel());

  const spools = $derived(indexSpools(inventories));
  const view = $derived.by(() => {
    void revision;
    const items = controller.visible();
    const proposals = items.flatMap((item) => item.proposals);
    const pending = (kind: "fill" | "overwrite") =>
      proposals.some(
        (proposal) =>
          proposal.kind === kind &&
          proposal.applicable &&
          controller.status(proposal) === "pending",
      );
    return {
      catalog: controller.catalog,
      info: controller.info,
      policy: controller.policy,
      counts: controller.counts(),
      filterCounts: controller.filterCounts(),
      filter: controller.filter,
      dropped: controller.dropped,
      busy: controller.busy,
      held: controller.heldCount(),
      undoLabel: controller.undoLabel(),
      items,
      shown: items.slice(0, limit).map((item) => ({
        item,
        statuses: new Map(
          item.proposals.map((proposal) => [proposal.id, controller.status(proposal)]),
        ),
      })),
      canFill: pending("fill"),
      canOverwrite: pending("overwrite"),
      corrections: correctionReport(controller.analysis.items),
    };
  });

  function changed(): void {
    revision += 1;
  }

  function act(change: () => number, done: (count: number) => string): void {
    const count = change();
    if (count) status = done(count);
    changed();
  }

  function setFilter(filter: ReferenceFilter): void {
    controller.setFilter(filter);
    limit = REFERENCE_PAGE;
    changed();
  }

  function setPolicy(policy: Policy): void {
    controller.setPolicy(policy);
    limit = REFERENCE_PAGE;
    changed();
  }

  function catalogChanged(next: SourceMessage | null): void {
    message = next;
    limit = REFERENCE_PAGE;
    changed();
  }

  async function showMore(): Promise<void> {
    const before = view.shown.length;
    limit += REFERENCE_PAGE;
    changed();
    await tick();
    list?.querySelectorAll<HTMLElement>("[data-spool]")[before]?.focus();
  }

  /** With focus inside a spool card, A accepts and R rejects its undecided suggestions. */
  function onCardKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== "a" && key !== "r") return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable]")) return;
    const spoolKey = target.closest<HTMLElement>("[data-spool]")?.dataset["spool"];
    const item = view.items.find((entry) => entry.spoolKey === spoolKey);
    const ids = (item?.proposals ?? [])
      .filter((proposal) => proposal.applicable && controller.status(proposal) === "pending")
      .map((proposal) => proposal.id);
    if (!ids.length) return;
    event.preventDefault();
    act(
      () => (key === "a" ? controller.accept(ids) : controller.reject(ids)),
      (count) => t(key === "a" ? "app.clean.accepted" : "app.clean.rejected", { count }),
    );
  }

  function exportCsv(): void {
    download(
      `spoolsync-reference-${new Date().toISOString().slice(0, 10)}.csv`,
      // A byte-order mark makes Excel read the file as UTF-8, so accented names survive.
      `﻿${referenceCsv(view.items, (key) => spoolLabel(spools.get(key), key))}`,
      "text/csv",
    );
    status = t("app.ref.downloaded");
  }

  async function copyCorrections(): Promise<void> {
    const { markdown, points, records } = view.corrections;
    try {
      await navigator.clipboard.writeText(markdown);
      status = t("reference.toast.copied", { points, records });
    } catch {
      // No clipboard access (permission refused, say): offer the text as a file.
      download(
        `spoolsync-catalog-corrections-${new Date().toISOString().slice(0, 10)}.md`,
        markdown,
        "text/markdown",
      );
      status = t("reference.toast.copyFailed");
    }
  }
</script>

<div class="reference">
  <p class="lead">
    {t("app.ref.lead")}
  </p>

  <ReferenceSource
    {controller}
    {store}
    {revision}
    {message}
    onCatalog={catalogChanged}
    onMessage={(next) => (message = next)}
    onChange={changed}
  />

  {#if view.info}
    <ReferenceCatalogInfo
      {controller}
      info={view.info}
      busy={view.busy}
      onCatalog={catalogChanged}
    />
  {/if}

  {#if view.catalog}
    <ReferencePolicy policy={view.policy} onChange={setPolicy} />

    <section class="results" aria-labelledby="reference-results-title">
      <h3 id="reference-results-title" class="visually-hidden">{t("app.ref.comparison")}</h3>
      <p class="summary" aria-live="polite">
        {[
          t("reference.summary", {
            spools: view.counts.spools,
            matched: view.counts.matched,
            needChoice: view.counts.ambiguous + view.counts.suggested,
            unmatched: view.counts.unmatched,
            proposals: view.counts.proposals,
            safe: view.counts.safe,
            review: view.counts.review,
            accepted: view.counts.accepted,
            rejected: view.counts.rejected,
            pending: view.counts.pending,
          }),
          view.counts.notApplicable
            ? t("reference.summary.notApplicable", { count: view.counts.notApplicable })
            : "",
          view.counts.colorMismatches
            ? t("reference.summary.colors", { count: view.counts.colorMismatches })
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      {#if view.dropped}
        <p class="note">{t("app.clean.dropped", { count: view.dropped })}</p>
      {/if}

      <div class="chips" role="group" aria-label={t("reference.filter.label")}>
        {#each FILTERS as [filter] (filter)}
          <ToggleButton
            label={t(`reference.filter.${filter}` as MessageKey)}
            count={view.filterCounts[filter]}
            pressed={view.filter === filter}
            onclick={() => setFilter(filter)}
          />
        {/each}
      </div>

      <div class="toolbar">
        <ButtonRoot
          class="button secondary compact"
          disabled={!view.canFill}
          onclick={() =>
            act(
              () => controller.fillAllMissing(),
              (count) => t("reference.toast.acceptedMissing", { count }),
            )
          }
        >
          {t("reference.action.fillAll")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary compact overwrite"
          disabled={!view.canOverwrite}
          title={t("reference.action.overwrite.title")}
          onclick={() =>
            act(
              () => controller.overwriteSelected(),
              (count) => t("reference.toast.acceptedOverwrites", { count }),
            )
          }
        >
          {t("reference.action.overwrite")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary compact"
          disabled={view.counts.accepted + view.counts.rejected === 0}
          onclick={() =>
            act(
              () => controller.clearChoices(),
              (count) => t("reference.toast.cleared", { count }),
            )
          }
        >
          {t("reference.action.clear")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary compact"
          disabled={!view.undoLabel}
          aria-label={
            view.undoLabel ? `${t("reference.action.undo")} ${view.undoLabel}` : undefined
          }
          onclick={() =>
            act(
              () => (controller.undo() ? 1 : 0),
              () => t("reference.action.undone"),
            )
          }
        >
          {t("reference.action.undo")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary compact"
          disabled={view.items.length === 0}
          onclick={exportCsv}
        >
          {t("reference.action.exportCsv")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary compact"
          disabled={view.corrections.records === 0}
          title={t("reference.action.copyCorrections.title")}
          onclick={copyCorrections}
        >
          {view.corrections.records
            ? t("reference.action.copyCorrections.count", { count: view.corrections.records })
            : t("reference.action.copyCorrections")}
        </ButtonRoot>
      </div>

      {#key view.catalog}
        <ReferenceColorFinder
          catalog={view.catalog}
          {spools}
          selectedFor={(key) => controller.selectedFor(key)}
        />
      {/key}

      {#if view.items.length}
        <p class="note">{t("reference.keyboard")}</p>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <ul class="cards" bind:this={list} onkeydown={onCardKey}>
          {#each view.shown as entry (entry.item.spoolKey)}
            <ReferenceCard
              item={entry.item}
              statuses={entry.statuses}
              spool={spools.get(entry.item.spoolKey)}
              onAct={act}
              {controller}
            />
          {/each}
        </ul>
        {#if view.items.length > limit}
          <ButtonRoot class="button secondary compact" onclick={showMore}>
            {t("reference.action.more", {
              shown: Math.min(REFERENCE_PAGE, view.items.length - limit),
              rest: view.items.length - limit,
            })}
          </ButtonRoot>
        {/if}
      {:else if view.counts.spools && view.filter !== "all"}
        <div class="empty-row">
          <p>{t("reference.empty.filter")}</p>
          <ButtonRoot class="button secondary compact" onclick={() => setFilter("all")}>
            {t("app.ref.showAll")}
          </ButtonRoot>
        </div>
      {:else}
        <p class="note">
          {view.counts.spools ? t("reference.empty.clean") : t("reference.empty.load")}
        </p>
      {/if}

      {#if view.counts.accepted}
        <p class="handoff">
          {t("app.clean.handoff", { count: view.counts.accepted })}
          <a href="#/apply">{t("app.clean.goApply")}</a>
        </p>
      {/if}
    </section>
  {:else}
    <p class="note">
      {#if view.held}
        {t("app.ref.held", { count: view.held })}
      {:else}
        {t("app.ref.start")}
      {/if}
    </p>
  {/if}
  <p class="visually-hidden" role="status" aria-live="polite">{status}</p>
</div>

<style>
  .reference {
    display: grid;
    gap: 14px;
    padding: 0 20px 20px;
  }
  .lead,
  .note,
  .summary,
  .handoff {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
  }
  .lead,
  .note {
    color: var(--muted);
  }
  .results {
    display: grid;
    gap: 12px;
  }
  .summary {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-variant-numeric: tabular-nums;
    padding: 10px 14px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    padding: 8px 10px;
  }
  .reference :global(.compact),
  .chips :global(.button) {
    min-height: 34px;
    padding-inline: 12px;
    font-size: 12.5px;
    border-radius: var(--radius-sm);
  }
  .toolbar :global(.overwrite:not(:disabled)) {
    border-color: color-mix(in oklab, var(--warning) 50%, var(--line-strong));
    color: var(--warning);
  }
  .cards {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .empty-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    background: var(--surface-subtle);
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    padding: 12px 14px;
  }
  .empty-row p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .handoff {
    background: var(--accent-soft);
    border: 1px solid color-mix(in oklab, var(--primary) 28%, transparent);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    padding: 10px 14px;
    font-variant-numeric: tabular-nums;
  }
  .handoff a {
    color: var(--accent-text);
    font-weight: 660;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .handoff a:hover {
    text-decoration-thickness: 2px;
  }
  @media (max-width: 440px) {
    .reference {
      padding-inline: 14px;
    }
  }
</style>
