<script lang="ts">
  import { tr, trDate } from "../../i18n";
  import type { CatalogInfo, ReferenceController } from "./reference-controller";

  import ReferenceRecord from "./ReferenceRecord.svelte";
  import type { SourceMessage } from "./ReferenceSource.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  let { controller, info, busy, onCatalog }: {
    controller: ReferenceController;
    info: CatalogInfo;
    busy: boolean;
    onCatalog: (message: SourceMessage | null) => void;
  } = $props();

  const id = $props.id();
  let query = $state("");
  let searched = $state("");
  const digits = $derived(searched.replace(/\D/g, ""));
  // `info` changes whenever a new catalog is set, so the lookup re-runs against it.
  const found = $derived(digits && info ? (controller.catalog?.lookupBarcode(digits) ?? []) : []);

  async function checkUpdates(): Promise<void> {
    onCatalog({ tone: "info", text: tr("app.ref.checking") });
    const outcome = await controller.fetchProvider(info.providerId, { check: true });
    if (outcome.kind === "stale") return;
    onCatalog(
      outcome.kind === "ok"
        ? { tone: "info", text: outcome.info.note ?? tr("app.ref.using", { count: outcome.info.usable }) }
        : outcome.kind === "invalid"
          ? { tone: "error", text: outcome.errors.join(" ") }
          : { tone: "error", text: outcome.message },
    );
  }

  function unload(): void {
    controller.unload();
    onCatalog(null);
  }

  function search(event: SubmitEvent): void {
    event.preventDefault();
    searched = query;
  }
</script>

<section class="catalog" aria-label={tr("app.ref.inUseLabel")}>
  <p class="title">
    {tr("app.ref.catalog", { provider: info.providerLabel, count: info.usable, name: info.name })}{info.origin === "cache" ? tr("app.ref.savedCopy") : info.origin === "snapshot" ? tr("app.ref.builtInCopy") : ""}
  </p>
  <p class="meta">
    {tr("app.ref.creditLine", { credit: info.attribution })}
    {info.license ? tr("app.ref.license", { license: info.license }) : tr("app.ref.noLicense")}
  </p>
  {#if info.origin !== "file"}
    <p class="meta">
      {tr("app.ref.asOf", { date: trDate(info.loadedAt, { dateStyle: "medium", timeStyle: "short" }) })}{info.note ? ` ${info.note}` : ""}
    </p>
  {/if}
  {#if info.skipped}<p class="meta">{tr("app.ref.skipped", { count: info.skipped })}</p>{/if}
  {#if info.warnings.length}
    <Collapsible.Root class="warnings">
      <Collapsible.Trigger class="warnings-trigger">{tr("app.ref.fileNotes", { count: info.warnings.length })}</Collapsible.Trigger>
      <Collapsible.Panel>
        <ul>{#each info.warnings.slice(0, 50) as warning, index (index)}<li>{warning}</li>{/each}</ul>
      </Collapsible.Panel>
    </Collapsible.Root>
  {/if}

  <form class="barcode" onsubmit={search}>
    <label for={`${id}-barcode`}>{tr("app.ref.barcode")}</label>
    <div class="row">
      <input id={`${id}-barcode`} type="text" inputmode="numeric" autocomplete="off" placeholder={tr("app.ref.barcodeHint")} bind:value={query} />
      <ButtonRoot class="button secondary compact" type="submit">{tr("app.ref.lookUp")}</ButtonRoot>
    </div>
  </form>
  <div class="found" role="status" aria-live="polite">
    {#if digits}
      {#if found.length}
        {#each found.slice(0, 10) as reference (reference.id)}
          <ReferenceRecord {reference} />
        {/each}
        {#if found.length > 10}<p class="meta">{tr("app.ref.moreBarcode", { count: found.length - 10 })}</p>{/if}
      {:else}
        <p class="meta">{digits.length < 6 ? tr("app.ref.minDigits") : tr("app.ref.noBarcode", { digits })}</p>
      {/if}
    {/if}
  </div>

  <div class="actions">
    {#if info.origin !== "file"}
      <ButtonRoot class="button secondary compact" disabled={busy} onclick={checkUpdates}>{tr("app.ref.checkUpdates")}</ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary compact" onclick={unload}>{tr("app.ref.unload")}</ButtonRoot>
  </div>
</section>

<style>
  .catalog { display: grid; gap: 6px; border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 12px; font-size: 13px; }
  .catalog p { margin: 0; }
  .title { font-weight: 650; overflow-wrap: anywhere; }
  .meta { color: var(--muted); font-size: 12px; }
  :global(.warnings-trigger) { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 12px; padding: 0; text-align: start; }
  :global(.warnings-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  :global(.warnings) ul { margin: 4px 0 0; padding-inline-start: 1.2em; color: var(--muted); font-size: 12px; }
  .barcode { display: grid; gap: 4px; margin-block-start: 6px; font-size: 12px; font-weight: 650; }
  .row { display: flex; gap: 8px; }
  .row input { flex: 1; min-inline-size: 0; min-height: 36px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 8px; }
  .found { display: grid; gap: 8px; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-block-start: 4px; }
  .catalog :global(.compact) { min-height: 36px; padding-inline: 12px; font-size: 12.5px; }
</style>
