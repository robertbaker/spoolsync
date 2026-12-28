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

  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import type { ReferenceController, ReferenceStore } from "./reference-controller";
  import ReferenceRemote from "./ReferenceRemote.svelte";

  let {
    controller,
    store,
    revision,
    message,
    onCatalog,
    onMessage,
    onChange,
  }: {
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
    "vendor",
    "name",
    "material",
    "colorName",
    "colorHex",
    "diameter",
    "density",
    "nozzleTempMin",
    "bedTempMin",
    "initialWeight",
    "emptySpoolWeight",
    "price",
    "barcode",
  ] as const;

  function chooseProvider(value: string): void {
    controller.setProvider(value as ReferenceProviderId);
    onCatalog(null);
  }

  async function readFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    // Clear immediately so choosing the same file starts a new read.
    input.value = "";
    try {
      const info = await controller.loadFileFrom(file.name, () => file.text());
      if (!info) return;
      onCatalog({
        tone: info.warnings.length || info.skipped ? "warning" : "info",
        text: info.skipped
          ? tr("app.ref.readSkipped", {
              count: info.usable,
              file: file.name,
              skipped: info.skipped,
            })
          : tr("app.ref.read", { count: info.usable, file: file.name }),
      });
    } catch (error) {
      onCatalog({ tone: "error", text: error instanceof Error ? error.message : String(error) });
    }
  }
</script>

<section class="source" aria-labelledby={`${id}-title`}>
  <h3 id={`${id}-title`}>{tr("app.ref.source")}</h3>
  <div class="provider">
    <label for={`${id}-provider`}>{tr("app.ref.from")}</label>
    <select
      id={`${id}-provider`}
      value={providerId}
      onchange={(event) => chooseProvider(event.currentTarget.value)}
    >
      {#each PROVIDERS as entry (entry.info.id)}
        <option value={entry.info.id}>{entry.info.label}</option>
      {/each}
    </select>
    {#if provider?.info.status === "needs-endpoint-config"}
      <span class="badge">{tr("app.ref.needsEndpoint")}</span>
    {/if}
  </div>

  {#if providerId === "file"}
    <label class="file" for={`${id}-file`}>
      {tr("app.ref.file")}
      <input
        id={`${id}-file`}
        type="file"
        accept=".json,.csv,.txt,application/json,text/csv"
        onchange={(event) => readFile(event.currentTarget)}
      />
    </label>
    <Collapsible.Root class="format">
      <Collapsible.Trigger class="format-trigger">{tr("app.ref.format")}</Collapsible.Trigger>
      <Collapsible.Panel class="format-body">
        <p>{tr("app.ref.formatIntro")}</p>
        <ul>
          {#each FORMAT as key (key)}
            <li>
              <strong>{tr(`app.ref.fmt.${key}`)}:</strong>
              {GENERIC_FIELD_ALIASES[key].slice(0, 5).join(", ")}
            </li>
          {/each}
        </ul>
        <p>{tr("app.ref.formatOutro")}</p>
      </Collapsible.Panel>
    </Collapsible.Root>
  {:else}
    {#key providerId}
      <ReferenceRemote
        {controller}
        {store}
        {revision}
        {providerId}
        {onCatalog}
        {onMessage}
        {onChange}
      />
    {/key}
  {/if}

  <p
    class="message"
    class:error={message?.tone === "error"}
    class:warning={message?.tone === "warning"}
    role={message?.tone === "error" ? "alert" : "status"}
    aria-live="polite"
  >
    {message?.text ?? ""}
  </p>
</section>

<style>
  .source {
    display: grid;
    gap: 10px;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    padding: 12px 14px;
  }
  h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .provider {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 13px;
  }
  .provider label {
    color: var(--muted);
    font-size: 12px;
    font-weight: 650;
  }
  select {
    min-height: 36px;
    max-inline-size: 100%;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.35rem;
    padding-inline-start: 10px;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .badge {
    border: 1px solid color-mix(in oklab, var(--warning) 36%, var(--line));
    background: color-mix(in oklab, var(--warning) 10%, var(--paper));
    color: var(--warning);
    border-radius: 999px;
    padding: 2px 9px;
    font-size: 11.5px;
    font-weight: 650;
  }
  .file {
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 650;
  }
  .file input {
    max-inline-size: 100%;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 400;
  }
  .file input::file-selector-button {
    min-height: 36px;
    margin-inline-end: 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    background: var(--paper);
    color: var(--ink);
    padding-inline: 12px;
    cursor: pointer;
    font: inherit;
    font-weight: 640;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  .file input::file-selector-button:hover {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
  }
  :global(.format) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    font-size: 12.5px;
    color: var(--muted);
  }
  :global(.format-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    padding: 8px 12px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.format-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.format-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.format-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.format-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.format-body) {
    display: grid;
    gap: 8px;
    padding: 0 12px 10px;
  }
  :global(.format-body) p {
    margin: 0;
  }
  :global(.format) ul {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-wrap: anywhere;
  }
  :global(.format) strong {
    color: var(--ink);
  }
  .message {
    min-block-size: 1.4em;
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .message.warning {
    color: var(--warning);
    font-weight: 560;
  }
  .message.error {
    color: var(--danger);
    font-weight: 560;
  }
</style>
