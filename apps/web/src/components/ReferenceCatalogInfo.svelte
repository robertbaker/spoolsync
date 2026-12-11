<script lang="ts">
  import type { CatalogInfo, ReferenceController } from "~/scripts/load/reference-controller";

  import { plural } from "../lib/cleanup-presentation";
  import ReferenceRecord from "./ReferenceRecord.svelte";
  import type { SourceMessage } from "./ReferenceSource.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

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
    onCatalog({ tone: "info", text: "Checking for updates…" });
    const outcome = await controller.fetchProvider(info.providerId, { check: true });
    if (outcome.kind === "stale") return;
    onCatalog(
      outcome.kind === "ok"
        ? { tone: "info", text: outcome.info.note ?? `Using ${plural(outcome.info.usable, "filament")}.` }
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

<section class="catalog" aria-label="Catalog in use">
  <p class="title">
    {info.providerLabel}: {plural(info.usable, "filament")} from {info.name}{info.origin === "cache" ? " (saved copy)" : info.origin === "snapshot" ? " (built-in copy)" : ""}
  </p>
  <p class="meta">
    Credit: {info.attribution}.
    {info.license ? `License: ${info.license}.` : "License: not stated by the source; check its terms before sharing this data."}
  </p>
  {#if info.origin !== "file"}
    <p class="meta">
      Data as of {new Date(info.loadedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.{info.note ? ` ${info.note}` : ""}
    </p>
  {/if}
  {#if info.skipped}<p class="meta">{plural(info.skipped, "record")} could not be used.</p>{/if}
  {#if info.warnings.length}
    <Collapsible.Root class="warnings">
      <Collapsible.Trigger class="warnings-trigger">Notes about the file ({info.warnings.length})</Collapsible.Trigger>
      <Collapsible.Panel>
        <ul>{#each info.warnings.slice(0, 50) as warning, index (index)}<li>{warning}</li>{/each}</ul>
      </Collapsible.Panel>
    </Collapsible.Root>
  {/if}

  <form class="barcode" onsubmit={search}>
    <label for={`${id}-barcode`}>Look up a barcode</label>
    <div class="row">
      <input id={`${id}-barcode`} type="text" inputmode="numeric" autocomplete="off" placeholder="Barcode digits (UPC / EAN)" bind:value={query} />
      <ButtonRoot class="button secondary compact" type="submit">Look up</ButtonRoot>
    </div>
  </form>
  <div class="found" role="status" aria-live="polite">
    {#if digits}
      {#if found.length}
        {#each found.slice(0, 10) as reference (reference.id)}
          <ReferenceRecord {reference} />
        {/each}
        {#if found.length > 10}<p class="meta">{found.length - 10} more records have this barcode.</p>{/if}
      {:else}
        <p class="meta">{digits.length < 6 ? "Enter at least 6 digits." : `No record in this catalog has the barcode ${digits}.`}</p>
      {/if}
    {/if}
  </div>

  <div class="actions">
    {#if info.origin !== "file"}
      <ButtonRoot class="button secondary compact" disabled={busy} onclick={checkUpdates}>Check for updates</ButtonRoot>
    {/if}
    <ButtonRoot class="button secondary compact" onclick={unload}>Unload catalog</ButtonRoot>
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
