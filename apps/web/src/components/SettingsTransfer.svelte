<script lang="ts">
  import { exportSettings, importSettings } from "~/lib/saved-data";
  import { download } from "~/scripts/sync/presentation";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { onImported }: { onImported?: () => void } = $props();

  let fileInput = $state<HTMLInputElement>();
  let status = $state("");
  let failed = $state(false);

  function exportFile(): void {
    download(`spoolsync-settings-${new Date().toISOString().slice(0, 10)}.json`, exportSettings(), "application/json");
    failed = false;
    status = "Settings exported. Import the file in the other browser or address.";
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
      status = `Imported ${count} ${count === 1 ? "setting" : "settings"}` +
        (outcome.skipped.length ? `; skipped ${outcome.skipped.length} that could not be used (such as credentials)` : "") +
        (count ? ". Reload the app to use them." : ".");
      if (count) onImported?.();
    } catch (error) {
      failed = true;
      status = error instanceof Error ? error.message : "The settings file could not be imported.";
    }
  }
</script>

<section class="settings-section" aria-labelledby="transfer-title">
  <div class="section-intro">
    <h2 id="transfer-title">Move to another browser</h2>
    <p>Export your preferences, file history, and match answers, then import them elsewhere. This is also how to bring settings over from the SpoolSync website’s older inventory pages. Connections and tokens are never included.</p>
  </div>
  <div class="transfer-actions">
    <ButtonRoot class="secondary-button" onclick={exportFile}>Export settings</ButtonRoot>
    <ButtonRoot class="secondary-button" onclick={() => fileInput?.click()}>Import settings</ButtonRoot>
    <input bind:this={fileInput} class="visually-hidden" type="file" accept=".json,application/json" aria-label="Settings file to import" onchange={importFile} />
  </div>
  <p class="transfer-status" class:error={failed} role="status">{status}</p>
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .transfer-actions { display: flex; flex-wrap: wrap; gap: .55rem; margin-block-start: 1rem; }
  .transfer-status { color: var(--muted); font-size: .8rem; margin-block: .75rem 0; min-height: 1.2rem; }
  .transfer-status.error { color: var(--danger); }
</style>
