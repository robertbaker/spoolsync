<script lang="ts">
  import { FIELD_LABELS, formatValue } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type ApplyLogEntry } from "@spoolsync/core/core/model";
  import { parseRollback, planRollback, type RollbackDocument, type RollbackPlan } from "@spoolsync/core/workflow";
  import type { SyncSession } from "~/scripts/sync/session";
  import { WRITABLE_API_SOURCES } from "../lib/server-connections";
  import { createWorkspaceApply } from "../lib/workspace-apply";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { session, onApplied }: { session: SyncSession | null; onApplied: (session: SyncSession) => void } = $props();

  const PREVIEW_LIMIT = 20;
  let fileInput = $state<HTMLInputElement>();
  let error = $state("");
  let review = $state.raw<{ document: RollbackDocument; plan: RollbackPlan; writable: boolean } | null>(null);
  let missingSource = $state("");
  let busy = $state(false);
  let logs = $state.raw<ApplyLogEntry[]>([]);
  let applyStatus = $state<HTMLDivElement>();

  const label = $derived(review ? SOURCE_LABELS[review.document.source] : "");
  const when = $derived(review?.document.createdAt
    ? new Date(review.document.createdAt).toLocaleString()
    : "an earlier sync");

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
    reset();
    if (!file) return;
    let document: RollbackDocument;
    try {
      document = parseRollback(await file.text());
    } catch (cause) {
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
      writable: inventory.origin === "api" && (WRITABLE_API_SOURCES as readonly string[]).includes(document.source),
    };
  }

  async function restore(): Promise<void> {
    if (!review || !session || !applyStatus || busy || !review.plan.fields) return;
    const { document, plan } = review;
    const applied = session;
    busy = true;
    try {
      const controller = createWorkspaceApply(applied, () => onApplied(applied));
      await controller.run(document.source, plan.changes, applyStatus);
      const result = controller.logs.get(document.source);
      if (result) logs = result;
    } finally {
      busy = false;
    }
  }
</script>

<section class="rollback-file" aria-labelledby="rollback-file-title">
  <h3 id="rollback-file-title">Review a rollback file</h3>
  <p>Choose a rollback file saved before an earlier write. Load that service first, then review what would be put back. Fields changed since are never overwritten.</p>
  <ButtonRoot class="secondary-button" disabled={busy} onclick={() => fileInput?.click()}>Choose rollback file</ButtonRoot>
  <input bind:this={fileInput} class="visually-hidden" type="file" accept=".json,application/json" aria-label="Rollback file" onchange={readFile} />

  {#if error}
    <p class="message error" role="alert">Cannot use that file. {error}</p>
  {:else if missingSource}
    <p class="message" role="status">Load {missingSource} first. SpoolSync needs its current values to know what can safely be put back.</p>
  {:else if review}
    {@const { plan } = review}
    <p class="message" role="status">
      Rollback file for {label} from {when}: {plan.fields} {plan.fields === 1 ? "field" : "fields"} in {plan.changes.length} {plan.changes.length === 1 ? "spool" : "spools"} can be put back.
    </p>
    {#if plan.changes.length}
      <ul class="changes">
        {#each plan.changes.slice(0, PREVIEW_LIMIT) as change (change.spool.sourceId)}
          <li>
            <strong>{[change.spool.vendor, change.spool.material, change.spool.name ?? `#${change.spool.sourceId}`].filter(Boolean).join(" ")}</strong>:
            {change.changes.map((item) => `${FIELD_LABELS[item.field]} ${formatValue(item.field, item.from)} → ${formatValue(item.field, item.to)}`).join("; ")}
          </li>
        {/each}
        {#if plan.changes.length > PREVIEW_LIMIT}
          <li class="muted">and {plan.changes.length - PREVIEW_LIMIT} more spools</li>
        {/if}
      </ul>
    {/if}
    {#if plan.skipped.length}
      <Collapsible.Root class="rollback-details">
        <Collapsible.Trigger class="rollback-trigger">{plan.skipped.length} left alone</Collapsible.Trigger>
        <Collapsible.Panel class="rollback-panel">
          <ul>
            {#each plan.skipped.slice(0, 50) as item, index (index)}
              <li>{item.label}{item.field ? `, ${FIELD_LABELS[item.field]}` : ""}: {item.reason}</li>
            {/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if plan.creations.length}
      <Collapsible.Root class="rollback-details">
        <Collapsible.Trigger class="rollback-trigger">{plan.creations.length} {plan.creations.length === 1 ? "spool was" : "spools were"} created by that sync</Collapsible.Trigger>
        <Collapsible.Panel class="rollback-panel">
          <p>SpoolSync never deletes spools. To undo these, delete them in {label} yourself:</p>
          <ul>
            {#each plan.creations.slice(0, 50) as item, index (index)}<li>{item.label}</li>{/each}
          </ul>
        </Collapsible.Panel>
      </Collapsible.Root>
    {/if}
    {#if review.writable}
      <ButtonRoot class="primary-button" disabled={busy || !plan.fields} onclick={() => void restore()}>
        {busy ? "Restoring…" : plan.fields ? `Restore ${plan.fields} ${plan.fields === 1 ? "field" : "fields"} in ${label}` : "Nothing to restore"}
      </ButtonRoot>
    {:else if plan.fields}
      <p class="message" role="status">Connect {label} in Add sources and fetch it from its server to restore these values.</p>
    {/if}
  {/if}
  <div bind:this={applyStatus} aria-live="polite"></div>
  {#if logs.length}
    <ul class="logs" aria-label="Restore results">
      {#each logs as entry, index (`${entry.groupId}-${index}`)}
        <li class:failed={!entry.ok}>{entry.ok ? "✓" : "!"} {entry.message}</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .rollback-file { border: 1px solid var(--line); border-radius: 12px; display: grid; gap: .65rem; justify-items: start; margin-block-start: 1rem; padding: 1rem; }
  h3, p { margin: 0; }
  h3 { font-size: .98rem; font-weight: 650; }
  p, li, :global(.rollback-trigger) { color: var(--muted); font-size: .84rem; line-height: 1.5; }
  .message { color: var(--ink); }
  .message.error { color: var(--danger); }
  ul { display: grid; gap: .3rem; margin: 0; padding-inline-start: 1.1rem; }
  .changes strong { color: var(--ink); font-weight: 620; }
  .muted { list-style: none; }
  :global(.rollback-trigger) { border: 0; background: transparent; cursor: pointer; font: inherit; padding: 0; text-align: start; }
  :global(.rollback-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  :global(.rollback-panel) { display: grid; gap: .3rem; padding-block-start: .3rem; }
  .logs { list-style: none; padding: 0; }
  .logs li { color: var(--green); }
  .logs li.failed { color: var(--danger); }
</style>
