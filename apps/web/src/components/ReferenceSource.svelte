<script module lang="ts">
  /** The line under the source controls: the result of the last load or fetch. */
  export interface SourceMessage {
    tone: "info" | "warning" | "error";
    text: string;
  }
</script>

<script lang="ts">
  import {
    GENERIC_FIELD_ALIASES,
    PROVIDERS,
    providerById,
    type ReferenceProviderId,
  } from "@spoolsync/core/core/reference";

  import type { ReferenceController, ReferenceStore } from "~/scripts/load/reference-controller";

  import { plural } from "../lib/cleanup-presentation";
  import ReferenceRemote from "./ReferenceRemote.svelte";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { controller, store, revision, message, onCatalog, onMessage, onChange }: {
    controller: ReferenceController;
    store: ReferenceStore;
    revision: number;
    message: SourceMessage | null;
    /** The catalog in use changed (or a load failed): redraw with this message. */
    onCatalog: (message: SourceMessage | null) => void;
    /** Replaces the message without redrawing the comparison (fetch progress, say). */
    onMessage: (message: SourceMessage | null) => void;
    /** Something else the controller holds changed. */
    onChange: () => void;
  } = $props();

  const id = $props.id();
  const providerId = $derived.by(() => {
    void revision;
    return controller.settings.providerId;
  });
  const provider = $derived(providerById(providerId));

  const FORMAT = [
    ["Brand", "vendor"],
    ["Product line", "name"],
    ["Material", "material"],
    ["Color name", "colorName"],
    ["Color (hex)", "colorHex"],
    ["Diameter", "diameter"],
    ["Density", "density"],
    ["Nozzle temperature", "nozzleTempMin"],
    ["Bed temperature", "bedTempMin"],
    ["Net weight", "initialWeight"],
    ["Empty spool weight", "emptySpoolWeight"],
    ["Price", "price"],
    ["Barcode", "barcode"],
  ] as const;

  function chooseProvider(value: string): void {
    controller.setProvider(value as ReferenceProviderId);
    onCatalog(null);
  }

  async function readFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const info = controller.loadFile(file.name, await file.text());
      onCatalog({
        tone: info.warnings.length || info.skipped ? "warning" : "info",
        text: `Read ${plural(info.usable, "filament")} from ${file.name}${info.skipped ? `; ${plural(info.skipped, "record")} could not be used` : ""}.`,
      });
    } catch (error) {
      onCatalog({ tone: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      // Choosing the same file again reads it again.
      input.value = "";
    }
  }
</script>

<section class="source" aria-labelledby={`${id}-title`}>
  <h3 id={`${id}-title`}>Source</h3>
  <div class="provider">
    <label for={`${id}-provider`}>Reference data from</label>
    <select id={`${id}-provider`} value={providerId} onchange={(event) => chooseProvider(event.currentTarget.value)}>
      {#each PROVIDERS as entry (entry.info.id)}
        <option value={entry.info.id}>{entry.info.label}</option>
      {/each}
    </select>
    {#if provider?.info.status === "needs-endpoint-config"}
      <span class="badge">Needs endpoint configuration</span>
    {/if}
  </div>

  {#if providerId === "file"}
    <label class="file" for={`${id}-file`}>
      Reference file (JSON or CSV)
      <input id={`${id}-file`} type="file" accept=".json,.csv,.txt,application/json,text/csv" onchange={(event) => readFile(event.currentTarget)} />
    </label>
    <Collapsible.Root class="format">
      <Collapsible.Trigger class="format-trigger">File format</Collapsible.Trigger>
      <Collapsible.Panel class="format-body">
        <p>
          A JSON list of records (or an object holding one list, optionally with attribution and license
          text), or a CSV with a header row. Names are matched ignoring case, spacing and punctuation.
          Every record needs a brand (or a barcode) and at least a color, name or material.
        </p>
        <ul>
          {#each FORMAT as [label, key] (key)}
            <li><strong>{label}:</strong> {GENERIC_FIELD_ALIASES[key].slice(0, 5).join(", ")}</li>
          {/each}
        </ul>
        <p>
          Temperatures can also be a range (nozzle_temp 190-220). Weights of 10 or less are read as
          kilograms. The reference file stays in this tab; nothing is uploaded.
        </p>
      </Collapsible.Panel>
    </Collapsible.Root>
  {:else}
    {#key providerId}
      <ReferenceRemote {controller} {store} {revision} {providerId} {onCatalog} {onMessage} {onChange} />
    {/key}
  {/if}

  <p class="message" class:error={message?.tone === "error"} class:warning={message?.tone === "warning"}
    role={message?.tone === "error" ? "alert" : "status"} aria-live="polite">{message?.text ?? ""}</p>
</section>

<style>
  .source { display: grid; gap: 10px; }
  h3 { margin: 0; font-size: 14px; font-weight: 700; }
  .provider { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; }
  .provider label { color: var(--muted); font-size: 12px; font-weight: 650; }
  select { min-height: 36px; max-inline-size: 100%; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 8px; }
  .badge { border: 1px solid color-mix(in oklab, var(--warning) 45%, var(--line)); border-radius: 999px; padding: 1px 9px; font-size: 11.5px; }
  .file { display: grid; gap: 6px; font-size: 13px; font-weight: 650; }
  .file input { max-inline-size: 100%; font-size: 12.5px; font-weight: 400; }
  :global(.format) { border: 1px solid var(--line); border-radius: 10px; font-size: 12.5px; color: var(--muted); }
  :global(.format-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; padding: 8px 12px; color: var(--ink); cursor: pointer; font: inherit; font-weight: 650; text-align: start; }
  :global(.format-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.format-body) { display: grid; gap: 8px; padding: 0 12px 10px; }
  :global(.format-body) p { margin: 0; }
  :global(.format) ul { display: grid; gap: 3px; margin: 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
  :global(.format) strong { color: var(--ink); }
  .message { min-block-size: 1.4em; margin: 0; color: var(--muted); font-size: 13px; }
  .message.warning { color: var(--warning); }
  .message.error { color: var(--danger); }
</style>
