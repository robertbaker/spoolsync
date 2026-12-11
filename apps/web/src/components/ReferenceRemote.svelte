<script lang="ts">
  import {
    FETCH_LIMITS,
    buildFetchConfig,
    defaultProviderSettings,
    providerById,
    type Pagination,
    type ProviderSettings,
    type ReferenceProviderId,
  } from "@spoolsync/core/core/reference";
  import { untrack } from "svelte";

  import type { CatalogInfo, ReferenceController, ReferenceStore } from "~/scripts/load/reference-controller";

  import { plural } from "../lib/cleanup-presentation";
  import type { SourceMessage } from "./ReferenceSource.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { controller, store, revision, providerId, onCatalog, onMessage, onChange }: {
    controller: ReferenceController;
    store: ReferenceStore;
    revision: number;
    providerId: ReferenceProviderId;
    onCatalog: (message: SourceMessage | null) => void;
    onMessage: (message: SourceMessage | null) => void;
    onChange: () => void;
  } = $props();

  const id = $props.id();
  const provider = $derived(providerById(providerId)!);
  // Unsaved endpoint settings; saved when they are used or "Save settings" is pressed.
  let draft = $state<ProviderSettings>(
    untrack(() => structuredClone(controller.settings.providers[providerId] ?? defaultProviderSettings(providerId))),
  );
  let mappingText = $state(untrack(() => (Object.keys(draft.mapping).length ? JSON.stringify(draft.mapping, null, 2) : "")));
  let mappingInvalid = $state(false);
  let errors = $state<string[]>([]);

  const busy = $derived.by(() => {
    void revision;
    return controller.busy;
  });
  const cached = $derived.by(() => {
    void revision;
    return controller.cached(providerId);
  });
  const hasCache = $derived.by(() => {
    void revision;
    return Boolean(store.loadCache()[providerId]);
  });

  function readMapping(): void {
    try {
      const parsed: unknown = mappingText.trim() ? JSON.parse(mappingText) : {};
      draft.mapping = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
      mappingInvalid = false;
    } catch {
      mappingInvalid = true;
    }
  }

  function setPaging(kind: Pagination["kind"]): void {
    draft.pagination =
      kind === "next-link"
        ? { kind: "next-link", path: "next" }
        : kind === "offset"
          ? { kind: "offset", offsetParam: "offset", limitParam: "limit", pageSize: 100 }
          : kind === "page"
            ? { kind: "page", pageParam: "page", firstPage: 1 }
            : { kind: "none" };
  }

  /** Checks and saves the draft; `false` (with the errors shown) when it cannot be used. */
  function save(): boolean {
    const checked = buildFetchConfig(providerId, $state.snapshot(draft) as ProviderSettings);
    errors = checked.ok ? [] : checked.errors;
    if (!checked.ok) return false;
    controller.saveProviderSettings(providerId, structuredClone($state.snapshot(draft) as ProviderSettings));
    return true;
  }

  /** What the load just did, in plain words. */
  function fetchedText(info: CatalogInfo): string {
    const count = plural(info.usable, "filament");
    const date = new Date(info.loadedAt).toLocaleDateString("en-GB");
    if (info.origin === "cache") return `Used the copy this browser kept (${count}, from ${date}).`;
    if (info.origin === "snapshot")
      return `Used the copy built into SpoolSync (${count}, from ${date}); ${info.name} was not asked for the catalog.`;
    return `Downloaded ${count} from ${info.name}.`;
  }

  async function fetchCatalog(force: boolean): Promise<void> {
    if (!save()) return;
    onMessage({ tone: "info", text: "Fetching…" });
    const pending = controller.fetchProvider(providerId, {
      force,
      onProgress: (progress) =>
        onMessage({ tone: "info", text: `Fetching… ${plural(progress.pages, "page")}, ${plural(progress.records, "record")}.` }),
    });
    onChange();
    const outcome = await pending;
    if (outcome.kind === "stale") return;
    if (outcome.kind === "ok") {
      const { info } = outcome;
      onCatalog({
        tone: info.warnings.length || (info.note && !info.note.startsWith("Checked")) ? "warning" : "info",
        text: [fetchedText(info), info.note].filter(Boolean).join(" "),
      });
    } else if (outcome.kind === "invalid") {
      errors = outcome.errors;
      onCatalog(null);
    } else {
      onCatalog({ tone: outcome.cancelled ? "info" : "error", text: outcome.cancelled ? "Fetch cancelled." : outcome.message });
    }
  }

  function cancel(): void {
    controller.cancel();
    onMessage({ tone: "info", text: "Fetch cancelled." });
    onChange();
  }

  async function clearCache(): Promise<void> {
    await store.clearCache(providerId);
    onMessage({ tone: "info", text: "Cached copy removed." });
    onChange();
  }
</script>

<div class="remote">
  {#if provider.info.status === "needs-endpoint-config"}
    <div class="notice" role="note">
      <p><strong>{provider.info.label} needs an endpoint before it can be used</strong></p>
      <p>
        SpoolSync does not ship a built-in address or field mapping for {provider.info.label}: its real
        response format is unverified, and nothing here is guessed. Enter the address and mapping below
        (see {provider.info.docsUrl ?? "its documentation"}), or download its data and load the file instead.
      </p>
      {#if provider.info.remaining.length}
        <ul>{#each provider.info.remaining as line (line)}<li>{line}</li>{/each}</ul>
      {/if}
    </div>
  {/if}

  <div class="actions">
    <ButtonRoot class="button compact" disabled={busy} onclick={() => fetchCatalog(false)}>Fetch</ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={busy} onclick={() => fetchCatalog(true)}>Fetch again</ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!busy} onclick={cancel}>Cancel</ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!hasCache} onclick={clearCache}>Clear cached copy</ButtonRoot>
  </div>
  {#if cached}
    <p class="hint">A copy fetched {new Date(cached.fetchedAt).toLocaleString()} is kept and still fresh.</p>
  {/if}

  <Collapsible.Root class="endpoint">
    <Collapsible.Trigger class="endpoint-trigger">Endpoint settings</Collapsible.Trigger>
    <Collapsible.Panel class="endpoint-body">
      <div class="fields">
      <label for={`${id}-url`}>Address (https only)
        <input id={`${id}-url`} type="url" autocomplete="off" spellcheck="false" bind:value={draft.urlTemplate}
          placeholder="https://… ({'{page}'}, {'{offset}'} and {'{limit}'} are filled in)" />
      </label>
      <label for={`${id}-mapping`} class="wide">Field mapping (JSON; leave empty to use the {provider.defaults ? "built-in mapping" : "generic names"})
        <textarea id={`${id}-mapping`} rows="5" spellcheck="false" bind:value={mappingText} oninput={readMapping}
          aria-invalid={mappingInvalid || undefined}></textarea>
      </label>
      <label for={`${id}-paging`}>Paging
        <select id={`${id}-paging`} value={draft.pagination.kind}
          onchange={(event) => setPaging(event.currentTarget.value as Pagination["kind"])}>
          <option value="none">One response</option>
          <option value="next-link">Next-page link in the response</option>
          <option value="offset">Record offset</option>
          <option value="page">Page number</option>
        </select>
      </label>
      {#if draft.pagination.kind === "next-link"}
        <label for={`${id}-next`}>Path to the next-page link
          <input id={`${id}-next`} type="text" spellcheck="false" bind:value={draft.pagination.path} placeholder="links.next" />
        </label>
      {:else if draft.pagination.kind === "offset"}
        <label for={`${id}-offset`}>Offset parameter
          <input id={`${id}-offset`} type="text" spellcheck="false" bind:value={draft.pagination.offsetParam} />
        </label>
        <label for={`${id}-limit`}>Page size parameter
          <input id={`${id}-limit`} type="text" spellcheck="false" bind:value={draft.pagination.limitParam} />
        </label>
        <label for={`${id}-size`}>Records per page
          <input id={`${id}-size`} type="number" min={FETCH_LIMITS.pageSize.min} max={FETCH_LIMITS.pageSize.max} bind:value={draft.pagination.pageSize} />
        </label>
      {:else if draft.pagination.kind === "page"}
        <label for={`${id}-page`}>Page parameter
          <input id={`${id}-page`} type="text" spellcheck="false" bind:value={draft.pagination.pageParam} />
        </label>
        <label for={`${id}-first`}>First page number (0 or 1)
          <input id={`${id}-first`} type="number" min="0" max="1" bind:value={draft.pagination.firstPage} />
        </label>
      {/if}
      <label for={`${id}-ttl`}>Keep fetched data for (hours, 0 = always fetch)
        <input id={`${id}-ttl`} type="number" min="0" max="720" bind:value={draft.ttlHours} />
      </label>
      <label for={`${id}-interval`}>Pause between requests (ms)
        <input id={`${id}-interval`} type="number" min="0" max={FETCH_LIMITS.minIntervalMs.max} bind:value={draft.minIntervalMs} />
      </label>
      <label for={`${id}-credit`}>Credit line (optional)
        <input id={`${id}-credit`} type="text" bind:value={draft.attribution} placeholder={provider.info.attribution} />
      </label>
    </div>
    <ButtonRoot class="button secondary compact" onclick={() => { if (save()) onMessage({ tone: "info", text: "Settings saved." }); }}>Save settings</ButtonRoot>
    </Collapsible.Panel>
  </Collapsible.Root>

  {#if errors.length}
    <ul class="errors" role="alert">{#each errors as error (error)}<li>{error}</li>{/each}</ul>
  {/if}
  <p class="hint">
    Built-in catalogs come from the copy on spoolsync.com when there is one, so the service is not
    contacted. Other fetches happen in this browser only, with no cookies and no sign-in, and a
    service must allow requests from other sites. If the browser blocks the request, download the
    data and load it as a file.
  </p>
</div>

<style>
  .remote { display: grid; gap: 10px; }
  .notice p { margin: 0 0 4px; }
  .notice ul { margin: 4px 0 0; padding-inline-start: 1.2em; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .remote :global(.compact) { min-height: 36px; padding-inline: 12px; font-size: 12.5px; }
  .hint { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
  :global(.endpoint) { border: 1px solid var(--line); border-radius: 10px; font-size: 12.5px; }
  :global(.endpoint-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; padding: 8px 12px; cursor: pointer; font: inherit; font-weight: 650; text-align: start; }
  :global(.endpoint-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.endpoint-body) { display: grid; gap: 10px; padding: 0 12px 12px; }
  .fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 10px; }
  .fields label { display: grid; gap: 4px; color: var(--muted); font-size: 12px; font-weight: 650; }
  .fields .wide { grid-column: 1 / -1; }
  .fields :is(input, select, textarea) { inline-size: 100%; min-height: 36px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding: 6px 8px; font-weight: 400; }
  textarea { font-family: ui-monospace, monospace; field-sizing: content; min-block-size: 6lh; }
  [aria-invalid="true"] { border-color: var(--danger); }
  .errors { margin: 0; padding-inline-start: 1.2em; color: var(--danger); font-size: 12.5px; }
</style>
