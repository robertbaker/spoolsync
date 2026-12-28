<script lang="ts">
  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { exportSettings, importSettings } from "./saved-data";

  let { onImported }: { onImported?: () => void } = $props();

  let fileInput = $state<HTMLInputElement>();
  let status = $state("");
  let failed = $state(false);

  function exportFile(): void {
    download(
      `spoolsync-settings-${new Date().toISOString().slice(0, 10)}.json`,
      exportSettings(),
      "application/json",
    );
    failed = false;
    status = tr("app.set.transfer.exported");
  }

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const outcome = importSettings(await file.text());
      failed = false;
      const count = outcome.imported.length;
      status =
        tr("app.set.transfer.imported", { count }) +
        (outcome.skipped.length
          ? tr("app.set.transfer.skipped", { count: outcome.skipped.length })
          : "") +
        (count ? tr("app.set.reloadToUse") : ".");
      if (count) onImported?.();
    } catch (error) {
      failed = true;
      status = error instanceof Error ? error.message : tr("app.set.transfer.failed");
    }
  }
</script>

<section class="settings-section" aria-labelledby="transfer-title">
  <div class="section-intro">
    <h2 id="transfer-title">{tr("app.set.transfer.title")}</h2>
    <p>{tr("app.set.transfer.hint")}</p>
  </div>
  <div class="transfer-actions">
    <ButtonRoot class="secondary-button" onclick={exportFile}>
      {tr("app.set.transfer.export")}
    </ButtonRoot>
    <ButtonRoot class="secondary-button" onclick={() => fileInput?.click()}>
      {tr("app.set.transfer.import")}
    </ButtonRoot>
    <input
      bind:this={fileInput}
      class="visually-hidden"
      type="file"
      accept=".json,application/json"
      aria-label={tr("app.set.transfer.file")}
      onchange={importFile}
    />
  </div>
  <p class="transfer-status" class:error={failed} role="status">{status}</p>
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
  .transfer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin-block-start: 1rem;
  }
  .transfer-status {
    color: var(--muted);
    font-size: 0.8rem;
    margin-block: 0.75rem 0;
    min-height: 1.2rem;
  }
  .transfer-status.error {
    color: var(--danger);
  }
</style>
