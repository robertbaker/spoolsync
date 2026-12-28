<script lang="ts">
  import { tick } from "svelte";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import {
    backupFilename,
    createBackupReport,
    inspectBackup,
    restoreBackup,
    type BackupInspection,
  } from "./saved-data";
  import {
    acceptedGroups,
    describeInspection,
    describeRestore,
    skippedHeading,
  } from "./settings-backup";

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
      const { text, skipped } = createBackupReport(now);
      download(backupFilename(now), text, "application/json");
      if (skipped.length) {
        const names = [...new Set(skipped.map((entry) => entry.group ?? entry.key))].join(", ");
        say(tr("app.set.backup.downloadedSkipped", { names }), "error");
      } else say(tr("app.set.backup.downloaded"));
    } catch {
      say(tr("app.set.backup.createFailed"), "error");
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
      if (id === revision)
        say(error instanceof Error ? error.message : tr("app.set.backup.readFailed"), "error");
      return;
    }
    if (id !== revision) return;
    pending = { name: file.name, text, inspection };
    if (!inspection.accepted.length) {
      say(tr("app.set.backup.nothing"), "error");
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
      say(error instanceof Error ? error.message : tr("app.set.backup.restoreFailed"), "error");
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
    <h2 id="backup-title">{tr("app.set.backup.title")}</h2>
    <p>{tr("app.set.backup.hint")}</p>
  </div>
  <div class="backup-actions">
    <ButtonRoot class="secondary-button" onclick={save}>{tr("app.set.backup.download")}</ButtonRoot>
    <ButtonRoot class="secondary-button" onclick={() => fileInput?.click()}>
      {tr("app.set.backup.restore")}
    </ButtonRoot>
    <input
      bind:this={fileInput}
      class="visually-hidden"
      type="file"
      accept=".json,application/json"
      aria-label={tr("app.set.backup.file")}
      onchange={choose}
    />
    {#if restored}
      <ButtonRoot class="secondary-button" onclick={() => location.reload()}>
        {tr("app.set.reload")}
      </ButtonRoot>
    {/if}
  </div>
  <p class="backup-status" class:ok={tone === "ok"} class:error={tone === "error"} role="status">
    {status}
  </p>

  {#if pending}
    <div class="backup-review" aria-labelledby="backup-review-title" role="group">
      <p class="review-title" id="backup-review-title">
        {tr("app.set.backup.review", { name: pending.name })}
      </p>
      {#if pending.inspection.accepted.length}
        <ul class="review-groups">
          {#each acceptedGroups(pending.inspection) as entry (entry.group)}
            <li>
              <span>{entry.group}</span><span>{tr("app.set.entries", { count: entry.count })}</span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if pending.inspection.skipped.length}
        <Collapsible.Root class="review-skipped">
          <Collapsible.Trigger class="review-skipped-trigger">
            {skippedHeading(pending.inspection)}
          </Collapsible.Trigger>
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
          <legend>{tr("app.set.backup.how")}</legend>
          <label>
            <input type="radio" name="backup-mode" value="merge" bind:group={mode} />
            {tr("app.set.backup.merge")}
          </label>
          <label>
            <input type="radio" name="backup-mode" value="replace" bind:group={mode} />
            {tr("app.set.backup.replace")}
          </label>
        </fieldset>
        <div class="backup-actions">
          <ButtonRoot
            class="button"
            ref={(element) => {
              confirmButton = element ?? undefined;
            }}
            onclick={restore}
          >
            {tr("app.set.backup.now")}
          </ButtonRoot>
          <ButtonRoot class="secondary-button" onclick={cancel}>{tr("app.set.cancel")}</ButtonRoot>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.08rem;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.55;
    margin-block-start: 0.35rem;
  }
  .backup-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin-block-start: 1rem;
  }
  .backup-status {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 0.75rem;
    min-height: 1.2em;
  }
  .backup-status.ok {
    color: var(--success);
  }
  .backup-status.error {
    color: var(--danger);
  }
  .backup-review {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    margin-block-start: 0.75rem;
    padding: 1rem;
  }
  .review-title {
    font-size: 0.88rem;
    font-weight: 650;
    overflow-wrap: anywhere;
  }
  .review-groups {
    list-style: none;
    margin: 0.6rem 0 0;
    padding: 0;
  }
  .review-groups li {
    border-block-end: 1px solid var(--line);
    display: flex;
    font-size: 0.82rem;
    justify-content: space-between;
    gap: 1rem;
    padding-block: 0.4rem;
  }
  .review-groups li span:first-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .review-groups li span:last-child {
    color: var(--muted);
    white-space: nowrap;
  }
  :global(.review-skipped) {
    color: var(--muted);
    font-size: 0.8rem;
    margin-block-start: 0.75rem;
  }
  :global(.review-skipped-trigger) {
    display: inline-flex;
    align-items: center;
    border: 0;
    background: transparent;
    padding: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    min-height: 32px;
  }
  :global(.review-skipped) ul {
    margin: 0.3rem 0 0;
    padding-inline-start: 1.2rem;
  }
  :global(.review-skipped) code {
    overflow-wrap: anywhere;
  }
  .restore-mode {
    border: 0;
    display: grid;
    gap: 0.35rem;
    margin: 1rem 0 0;
    min-inline-size: 0;
    padding: 0;
  }
  .restore-mode legend {
    font-size: 0.84rem;
    font-weight: 650;
    margin-block-end: 0.35rem;
    padding: 0;
  }
  .restore-mode label {
    align-items: flex-start;
    cursor: pointer;
    display: flex;
    font-size: 0.84rem;
    gap: 0.5rem;
    line-height: 1.45;
    min-height: 32px;
  }
  .restore-mode label:hover {
    color: var(--accent-text);
  }
  :global(.review-skipped-trigger:focus-visible),
  .restore-mode input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .restore-mode input {
    accent-color: var(--primary);
    block-size: 1.05rem;
    flex: none;
    inline-size: 1.05rem;
    margin: 0.1rem 0 0;
  }
</style>
