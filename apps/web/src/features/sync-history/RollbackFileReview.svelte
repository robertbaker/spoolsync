<script lang="ts">
  import { formatValue } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type ApplyLogEntry } from "@spoolsync/core/core/model";
  import {
    parseRollback,
    planRollback,
    type RollbackDocument,
    type RollbackPlan,
  } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { fieldLabel, tr } from "../../i18n";
  import { createWorkspaceApply } from "../apply/workspace-apply";
  import { WRITABLE_API_SOURCES } from "../sources/server-connections";

  let {
    session,
    onApplied,
  }: { session: SyncSession | null; onApplied: (session: SyncSession) => void } = $props();

  const PREVIEW_LIMIT = 20;
  let fileInput = $state<HTMLInputElement>();
  let error = $state("");
  let review = $state.raw<{
    document: RollbackDocument;
    plan: RollbackPlan;
    writable: boolean;
  } | null>(null);
  let missingSource = $state("");
  let busy = $state(false);
  let logs = $state.raw<ApplyLogEntry[]>([]);
  let applyStatus = $state<HTMLDivElement>();
  let readRevision = 0;

  const label = $derived(review ? SOURCE_LABELS[review.document.source] : "");
  const when = $derived(
    review?.document.createdAt
      ? new Date(review.document.createdAt).toLocaleString()
      : tr("app.rbf.earlierSync"),
  );

  function reset(): void {
    error = "";
    review = null;
    missingSource = "";
    logs = [];
    applyStatus?.replaceChildren();
  }

  async function readFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    const revision = ++readRevision;
    reset();
    if (!file) return;
    let document: RollbackDocument;
    try {
      const text = await file.text();
      if (revision !== readRevision) return;
      document = parseRollback(text);
    } catch (cause) {
      if (revision !== readRevision) return;
      error = cause instanceof Error ? cause.message : String(cause);
      return;
    }
    const inventory = session?.loaded.get(document.source);
    if (!inventory) {
      missingSource = SOURCE_LABELS[document.source];
      return;
    }
    review = {
      document,
      plan: planRollback(document, inventory),
      writable:
        inventory.origin === "api" &&
        (WRITABLE_API_SOURCES as readonly string[]).includes(document.source),
    };
  }

  async function restore(): Promise<void> {
    if (!review || !session || !applyStatus || busy || !review.plan.fields) return;
    const { document, plan } = review;
    const applied = session;
    const current = applied.loaded.get(document.source);
    if (!current) {
      reset();
      missingSource = SOURCE_LABELS[document.source];
      return;
    }
    // The inventory may have changed since the file was chosen; show the fresh plan instead of writing stale values.
    const fresh = planRollback(document, current);
    if (JSON.stringify(fresh.changes) !== JSON.stringify(plan.changes)) {
      review = { document, plan: fresh, writable: review.writable };
      return;
    }
    busy = true;
    try {
      const controller = createWorkspaceApply(applied, () => onApplied(applied));
      await controller.run(document.source, plan.changes, applyStatus);
      const result = controller.logs.get(document.source);
      if (result) logs = result;
      const reloaded = applied.loaded.get(document.source);
      if (reloaded && review?.document === document)
        review = { ...review, plan: planRollback(document, reloaded) };
    } finally {
      busy = false;
    }
  }
</script>

<section class="rollback-file" aria-labelledby="rollback-file-title">
  <h3 id="rollback-file-title">{tr("app.rbf.title")}</h3>
  <p>{tr("app.rbf.intro")}</p>
  <ButtonRoot class="secondary-button" disabled={busy} onclick={() => fileInput?.click()}>
    {tr("app.rbf.choose")}
  </ButtonRoot>
  <input
    bind:this={fileInput}
    class="visually-hidden"
    type="file"
    accept=".json,application/json"
    aria-label={tr("app.rbf.fileLabel")}
    onchange={readFile}
  />

  {#if error}
    <p class="message error" role="alert">{tr("app.rbf.cannotUse", { error })}</p>
  {:else if missingSource}
    <p class="message" role="status">{tr("app.rbf.loadFirst", { service: missingSource })}</p>
  {:else if review}
    {@const { plan } = review}
    <p class="message" role="status">
      {tr("app.rbf.summary", {
        service: label,
        when,
        fields: plan.fields,
        spools: plan.changes.length,
      })}
    </p>
    {#if plan.changes.length}
      <ul class="changes">
        {#each plan.changes.slice(0, PREVIEW_LIMIT) as change (change.spool.sourceId)}
          <li>
            <strong>
              {[
                change.spool.vendor,
                change.spool.material,
                change.spool.name ?? `#${change.spool.sourceId}`,
              ]
                .filter(Boolean)
                .join(" ")}
            </strong>:
            {change.changes
              .map(
                (item) =>
                  `${fieldLabel(item.field)} ${formatValue(item.field, item.from)} → ${formatValue(item.field, item.to)}`,
              )
              .join("; ")}
          </li>
        {/each}
        {#if plan.changes.length > PREVIEW_LIMIT}
          <li class="muted">
            {tr("app.rbf.more", { count: plan.changes.length - PREVIEW_LIMIT })}
          </li>
        {/if}
      </ul>
    {/if}
    {#if plan.skipped.length}
      <Collapsible.Root class="rollback-details">
        <Collapsible.Trigger class="rollback-trigger">
          {tr("app.rbf.leftAlone", { count: plan.skipped.length })}
        </Collapsible.Trigger>
        <Collapsible.Panel class="rollback-panel">
          <ul>
            {#each plan.skipped.slice(0, 50) as item, index (index)}
              <li>{item.label}{item.field ? `, ${fieldLabel(item.field)}` : ""}: {item.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if plan.creations.length}
      <Collapsible.Root class="rollback-details">
        <Collapsible.Trigger class="rollback-trigger">
          {tr("app.rbf.created", { count: plan.creations.length })}
        </Collapsible.Trigger>
        <Collapsible.Panel class="rollback-panel">
          <p>{tr("app.rbf.neverDeletes", { service: label })}</p>
          <ul>
            {#each plan.creations.slice(0, 50) as item, index (index)}<li>{item.label}</li>{/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if review.writable}
      <ButtonRoot
        class="primary-button"
        disabled={busy || !plan.fields}
        onclick={() => void restore()}
      >
        {busy
          ? tr("app.rbf.restoring")
          : plan.fields
            ? tr("app.rbf.restore", { count: plan.fields, service: label })
            : tr("app.rbf.nothing")}
      </ButtonRoot>
    {:else if plan.fields}
      <p class="message" role="status">{tr("app.rbf.connect", { service: label })}</p>
    {/if}
  {/if}
  <div bind:this={applyStatus} aria-live="polite"></div>
  {#if logs.length}
    <ul class="logs" aria-label={tr("app.rbf.logs")}>
      {#each logs as entry, index (`${entry.groupId}-${index}`)}
        <li class:failed={!entry.ok}>{entry.ok ? "✓" : "!"} {entry.message}</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .rollback-file {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-elevated);
    box-shadow: var(--shadow-sm);
    display: grid;
    gap: 0.75rem;
    justify-items: start;
    margin-block-start: 1rem;
    padding: 1.125rem;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    color: var(--ink);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  p,
  li {
    color: var(--muted);
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .message {
    inline-size: 100%;
    padding: 0.625rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .message.error {
    border-color: color-mix(in oklab, var(--danger) 35%, var(--line));
    background: color-mix(in oklab, var(--danger) 8%, var(--paper));
    color: var(--danger);
  }
  ul {
    display: grid;
    gap: 0.35rem;
    margin: 0;
    padding-inline-start: 1.15rem;
  }
  .changes {
    inline-size: 100%;
    padding: 0.75rem 0.875rem 0.75rem 1.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    font-variant-numeric: tabular-nums;
  }
  .changes strong {
    color: var(--ink);
    font-weight: 640;
  }
  .muted {
    list-style: none;
    color: var(--muted);
    font-style: italic;
  }
  :global(.rollback-details) {
    inline-size: 100%;
  }
  :global(.rollback-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-block-size: 2.25rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: transparent;
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 640;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    color: var(--accent-text);
    text-align: start;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  :global(.rollback-trigger:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 24%, transparent);
  }
  :global(.rollback-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
  }
  :global(.rollback-panel) {
    display: grid;
    gap: 0.375rem;
    margin-block-start: 0.375rem;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
  }
  .logs {
    inline-size: 100%;
    list-style: none;
    padding: 0;
    gap: 0.375rem;
    font-variant-numeric: tabular-nums;
  }
  .logs li {
    padding: 0.45rem 0.7rem;
    border: 1px solid color-mix(in oklab, var(--success) 28%, var(--line));
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--success) 8%, var(--paper));
    color: var(--success);
    font-size: 0.825rem;
    font-weight: 560;
  }
  .logs li.failed {
    border-color: color-mix(in oklab, var(--danger) 32%, var(--line));
    background: color-mix(in oklab, var(--danger) 8%, var(--paper));
    color: var(--danger);
  }
  @media (prefers-reduced-motion: reduce) {
    :global(.rollback-trigger) {
      transition: none;
    }
  }
</style>
