<script lang="ts">
  import { tick } from "svelte";

  import { backupFilename, createBackup, inspectBackup, restoreBackup, type BackupInspection } from "~/lib/saved-data";
  import { download } from "~/scripts/sync/presentation";
  import { acceptedGroups, describeInspection, describeRestore, skippedHeading } from "../lib/settings-backup";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { onRestored }: { onRestored: () => void } = $props();

  interface PendingRestore {
    name: string;
    text: string;
    inspection: BackupInspection;
  }

  let fileInput = $state<HTMLInputElement>();
  let confirmButton = $state<HTMLButtonElement>();
  let pending = $state.raw<PendingRestore | null>(null);
  let mode = $state<"merge" | "replace">("merge");
  let status = $state("");
  let tone = $state<"plain" | "ok" | "error">("plain");
  let restored = $state(false);
  /** Rejects a file read that finishes after a newer file was chosen. */
  let revision = 0;

  function say(message: string, next: typeof tone = "plain"): void {
    status = message;
    tone = next;
  }

  function save(): void {
    try {
      const now = new Date();
      download(backupFilename(now), createBackup(now), "application/json");
      say("Backup downloaded. It never includes connections, tokens, loaded inventories, or sync history.");
    } catch {
      say("Could not create the backup file.", "error");
    }
  }

  async function choose(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    pending = null;
    mode = "merge";
    if (!file) return;
    const id = ++revision;
    let text: string;
    let inspection: BackupInspection;
    try {
      text = await file.text();
      inspection = inspectBackup(text);
    } catch (error) {
      if (id === revision) say(error instanceof Error ? error.message : "Could not read that file.", "error");
      return;
    }
    if (id !== revision) return;
    pending = { name: file.name, text, inspection };
    if (!inspection.accepted.length) {
      say("Nothing in that file can be restored.", "error");
      return;
    }
    say(describeInspection(file.name, inspection));
    await tick();
    confirmButton?.focus();
  }

  function restore(): void {
    if (!pending) return;
    try {
      const result = restoreBackup(pending.text, mode);
      pending = null;
      restored = true;
      say(describeRestore(result), "ok");
      onRestored();
    } catch (error) {
      say(error instanceof Error ? error.message : "Could not restore the backup.", "error");
    }
  }

  function cancel(): void {
    pending = null;
    say("");
    fileInput?.focus();
  }
</script>

<section class="settings-section" aria-labelledby="backup-title">
  <div class="section-intro">
    <h2 id="backup-title">Backup and restore</h2>
    <p>One file with your preferences, saved views, file history, watchlist, trend history, match answers, and weigh-in values. It never includes connections, tokens, loaded inventories, or sync history.</p>
  </div>
  <div class="backup-actions">
    <ButtonRoot class="secondary-button" onclick={save}>Download backup</ButtonRoot>
    <ButtonRoot class="secondary-button" onclick={() => fileInput?.click()}>Restore from backup…</ButtonRoot>
    <input bind:this={fileInput} class="visually-hidden" type="file" accept=".json,application/json" aria-label="Backup file to restore" onchange={choose} />
    {#if restored}
      <ButtonRoot class="secondary-button" onclick={() => location.reload()}>Reload the app</ButtonRoot>
    {/if}
  </div>
  <p class="backup-status" class:ok={tone === "ok"} class:error={tone === "error"} role="status">{status}</p>

  {#if pending}
    <div class="backup-review" aria-labelledby="backup-review-title" role="group">
      <p class="review-title" id="backup-review-title">Review {pending.name}</p>
      {#if pending.inspection.accepted.length}
        <ul class="review-groups">
          {#each acceptedGroups(pending.inspection) as entry (entry.group)}
            <li><span>{entry.group}</span><span>{entry.count} {entry.count === 1 ? "entry" : "entries"}</span></li>
          {/each}
        </ul>
      {/if}
      {#if pending.inspection.skipped.length}
        <Collapsible.Root class="review-skipped">
          <Collapsible.Trigger class="review-skipped-trigger">{skippedHeading(pending.inspection)}</Collapsible.Trigger>
          <Collapsible.Panel>
            <ul>
              {#each pending.inspection.skipped as skip (skip.key)}
                <li><code>{skip.key}</code>: {skip.reason}</li>
              {/each}
            </ul>
          </Collapsible.Panel>
        </Collapsible.Root>
      {/if}
      {#if pending.inspection.accepted.length}
        <fieldset class="restore-mode">
          <legend>How to restore</legend>
          <label><input type="radio" name="backup-mode" value="merge" bind:group={mode} /> Merge: keep settings the backup does not mention</label>
          <label><input type="radio" name="backup-mode" value="replace" bind:group={mode} /> Replace: make my settings exactly the backup</label>
        </fieldset>
        <div class="backup-actions">
          <ButtonRoot class="button" ref={(element) => { confirmButton = element ?? undefined; }} onclick={restore}>Restore now</ButtonRoot>
          <ButtonRoot class="secondary-button" onclick={cancel}>Cancel</ButtonRoot>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .backup-actions { display: flex; flex-wrap: wrap; gap: .55rem; margin-block-start: 1rem; }
  .backup-status { color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: .75rem; min-height: 1.2em; }
  .backup-status.ok { color: var(--success); }
  .backup-status.error { color: var(--danger); }
  .backup-review { background: var(--secondary); border-radius: 12px; corner-shape: squircle; margin-block-start: .75rem; padding: 1rem; }
  .review-title { font-size: .88rem; font-weight: 650; overflow-wrap: anywhere; }
  .review-groups { list-style: none; margin: .6rem 0 0; padding: 0; }
  .review-groups li { border-block-end: 1px solid var(--line); display: flex; font-size: .82rem; justify-content: space-between; gap: 1rem; padding-block: .4rem; }
  .review-groups li span:last-child { color: var(--muted); white-space: nowrap; }
  :global(.review-skipped) { color: var(--muted); font-size: .8rem; margin-block-start: .75rem; }
  :global(.review-skipped-trigger) { display: inline-flex; align-items: center; border: 0; background: transparent; padding: 0; color: inherit; cursor: pointer; font: inherit; min-height: 32px; }
  :global(.review-skipped) ul { margin: .3rem 0 0; padding-inline-start: 1.2rem; }
  :global(.review-skipped) code { overflow-wrap: anywhere; }
  .restore-mode { border: 0; display: grid; gap: .35rem; margin: 1rem 0 0; min-inline-size: 0; padding: 0; }
  .restore-mode legend { font-size: .84rem; font-weight: 650; margin-block-end: .35rem; padding: 0; }
  .restore-mode label { align-items: flex-start; cursor: pointer; display: flex; font-size: .84rem; gap: .5rem; line-height: 1.45; min-height: 32px; }
  .restore-mode input { block-size: 1.05rem; flex: none; inline-size: 1.05rem; margin: .1rem 0 0; }
</style>
