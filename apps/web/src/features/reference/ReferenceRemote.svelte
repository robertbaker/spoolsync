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

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr, trDate } from "../../i18n";
  import type { CatalogInfo, ReferenceController, ReferenceStore } from "./reference-controller";
  import type { SourceMessage } from "./ReferenceSource.svelte";

  let {
    controller,
    store,
    revision,
    providerId,
    onCatalog,
    onMessage,
    onChange,
  }: {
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
    untrack(() =>
      structuredClone(
        controller.settings.providers[providerId] ?? defaultProviderSettings(providerId),
      ),
    ),
  );
  let mappingText = $state(
    untrack(() =>
      Object.keys(draft.mapping).length ? JSON.stringify(draft.mapping, null, 2) : "",
    ),
  );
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
      draft.mapping =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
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
    controller.saveProviderSettings(
      providerId,
      structuredClone($state.snapshot(draft) as ProviderSettings),
    );
    return true;
  }

  /** What the load just did, in plain words. */
  function fetchedText(info: CatalogInfo): string {
    const count = info.usable;
    const date = trDate(info.loadedAt, { dateStyle: "medium" });
    if (info.origin === "cache") return tr("app.ref.usedCache", { count, date });
    if (info.origin === "snapshot")
      return tr("app.ref.usedSnapshot", { count, date, name: info.name });
    return tr("app.ref.downloadedFrom", { count, name: info.name });
  }

  async function fetchCatalog(force: boolean): Promise<void> {
    if (!save()) return;
    onMessage({ tone: "info", text: tr("app.ref.fetching") });
    const pending = controller.fetchProvider(providerId, {
      force,
      onProgress: (progress) =>
        onMessage({
          tone: "info",
          text: tr("app.ref.fetchingProgress", {
            pages: progress.pages,
            records: progress.records,
          }),
        }),
    });
    onChange();
    const outcome = await pending;
    if (outcome.kind === "stale") return;
    if (outcome.kind === "ok") {
      const { info } = outcome;
      onCatalog({
        tone:
          info.warnings.length || (info.note && !info.note.startsWith("Checked"))
            ? "warning"
            : "info",
        text: [fetchedText(info), info.note].filter(Boolean).join(" "),
      });
    } else if (outcome.kind === "invalid") {
      errors = outcome.errors;
      onCatalog(null);
    } else {
      onCatalog({
        tone: outcome.cancelled ? "info" : "error",
        text: outcome.cancelled ? tr("app.ref.cancelled") : outcome.message,
      });
    }
  }

  function cancel(): void {
    controller.cancel();
    onMessage({ tone: "info", text: tr("app.ref.cancelled") });
    onChange();
  }

  async function clearCache(): Promise<void> {
    await store.clearCache(providerId);
    onMessage({ tone: "info", text: tr("app.ref.cacheRemoved") });
    onChange();
  }
</script>

<div class="remote">
  {#if provider.info.status === "needs-endpoint-config"}
    <div class="notice" role="note">
      <p><strong>{tr("app.ref.needsTitle", { service: provider.info.label })}</strong></p>
      <p>
        {tr("app.ref.needsText", {
          service: provider.info.label,
          docs: provider.info.docsUrl ?? tr("app.ref.itsDocs"),
        })}
      </p>
      {#if provider.info.remaining.length}
        <ul>
          {#each provider.info.remaining as line (line)}<li>{line}</li>{/each}
        </ul>
      {/if}
    </div>
  {/if}

  <div class="actions">
    <ButtonRoot class="button compact" disabled={busy} onclick={() => fetchCatalog(false)}>
      {tr("app.ref.fetch")}
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={busy} onclick={() => fetchCatalog(true)}>
      {tr("app.ref.fetchAgain")}
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!busy} onclick={cancel}>
      {tr("app.ref.cancel")}
    </ButtonRoot>
    <ButtonRoot class="button secondary compact" disabled={!hasCache} onclick={clearCache}>
      {tr("app.ref.clearCache")}
    </ButtonRoot>
  </div>
  {#if cached}
    <p class="hint">
      {tr("app.ref.fresh", {
        date: trDate(cached.fetchedAt, { dateStyle: "medium", timeStyle: "short" }),
      })}
    </p>
  {/if}

  <Collapsible.Root class="endpoint">
    <Collapsible.Trigger class="endpoint-trigger">{tr("app.ref.endpoint")}</Collapsible.Trigger>
    <Collapsible.Panel class="endpoint-body">
      <div class="fields">
        <label for={`${id}-url`}>
          {tr("app.ref.address")}
          <input
            id={`${id}-url`}
            type="url"
            inputmode="url"
            enterkeyhint="done"
            autocomplete="off"
            spellcheck="false"
            bind:value={draft.urlTemplate}
            placeholder={tr("app.ref.addressHint", {
              page: "{page}",
              offset: "{offset}",
              limit: "{limit}",
            })}
          />
        </label>
        <label for={`${id}-mapping`} class="wide">
          {tr(provider.defaults ? "app.ref.mappingBuiltIn" : "app.ref.mappingGeneric")}
          <textarea
            id={`${id}-mapping`}
            rows="5"
            spellcheck="false"
            bind:value={mappingText}
            oninput={readMapping}
            aria-invalid={mappingInvalid || undefined}
          ></textarea>
        </label>
        <label for={`${id}-paging`}>
          {tr("app.ref.paging")}
          <select
            id={`${id}-paging`}
            value={draft.pagination.kind}
            onchange={(event) => setPaging(event.currentTarget.value as Pagination["kind"])}
          >
            <option value="none">{tr("app.ref.paging.none")}</option>
            <option value="next-link">{tr("app.ref.paging.next")}</option>
            <option value="offset">{tr("app.ref.paging.offset")}</option>
            <option value="page">{tr("app.ref.paging.page")}</option>
          </select>
        </label>
        {#if draft.pagination.kind === "next-link"}
          <label for={`${id}-next`}>
            {tr("app.ref.nextPath")}
            <input
              id={`${id}-next`}
              type="text"
              spellcheck="false"
              bind:value={draft.pagination.path}
              placeholder="links.next"
            />
          </label>
        {:else if draft.pagination.kind === "offset"}
          <label for={`${id}-offset`}>
            {tr("app.ref.offsetParam")}
            <input
              id={`${id}-offset`}
              type="text"
              spellcheck="false"
              bind:value={draft.pagination.offsetParam}
            />
          </label>
          <label for={`${id}-limit`}>
            {tr("app.ref.limitParam")}
            <input
              id={`${id}-limit`}
              type="text"
              spellcheck="false"
              bind:value={draft.pagination.limitParam}
            />
          </label>
          <label for={`${id}-size`}>
            {tr("app.ref.pageSize")}
            <input
              id={`${id}-size`}
              type="number"
              inputmode="numeric"
              min={FETCH_LIMITS.pageSize.min}
              max={FETCH_LIMITS.pageSize.max}
              bind:value={draft.pagination.pageSize}
            />
          </label>
        {:else if draft.pagination.kind === "page"}
          <label for={`${id}-page`}>
            {tr("app.ref.pageParam")}
            <input
              id={`${id}-page`}
              type="text"
              spellcheck="false"
              bind:value={draft.pagination.pageParam}
            />
          </label>
          <label for={`${id}-first`}>
            {tr("app.ref.firstPage")}
            <input
              id={`${id}-first`}
              type="number"
              inputmode="numeric"
              min="0"
              max="1"
              bind:value={draft.pagination.firstPage}
            />
          </label>
        {/if}
        <label for={`${id}-ttl`}>
          {tr("app.ref.ttl")}
          <input
            id={`${id}-ttl`}
            type="number"
            inputmode="numeric"
            min="0"
            max="720"
            bind:value={draft.ttlHours}
          />
        </label>
        <label for={`${id}-interval`}>
          {tr("app.ref.interval")}
          <input
            id={`${id}-interval`}
            type="number"
            inputmode="numeric"
            min="0"
            max={FETCH_LIMITS.minIntervalMs.max}
            bind:value={draft.minIntervalMs}
          />
        </label>
        <label for={`${id}-credit`}>
          {tr("app.ref.credit")}
          <input
            id={`${id}-credit`}
            type="text"
            bind:value={draft.attribution}
            placeholder={provider.info.attribution}
          />
        </label>
      </div>
      <ButtonRoot
        class="button secondary compact"
        onclick={() => {
          if (save()) onMessage({ tone: "info", text: tr("app.ref.saved") });
        }}
      >
        {tr("app.ref.save")}
      </ButtonRoot>
    </Collapsible.Panel>
  </Collapsible.Root>

  {#if errors.length}
    <ul class="errors" role="alert">
      {#each errors as error (error)}<li>{error}</li>{/each}
    </ul>
  {/if}
  <p class="hint">
    {tr("app.ref.remoteNote")}
  </p>
</div>

<style>
  .remote {
    display: grid;
    gap: 10px;
  }
  .notice p {
    margin: 0 0 4px;
  }
  .notice ul {
    margin: 4px 0 0;
    padding-inline-start: 1.2em;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .remote :global(.compact) {
    min-height: 36px;
    padding-inline: 12px;
    font-size: 12.5px;
    border-radius: var(--radius-sm);
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  :global(.endpoint) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 12.5px;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.endpoint:hover) {
    border-color: var(--line-strong);
  }
  :global(.endpoint-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: inherit;
    padding: 9px 12px;
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.endpoint-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.endpoint-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.endpoint-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.endpoint-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.endpoint-body) {
    display: grid;
    gap: 10px;
    padding: 0 12px 12px;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
    gap: 10px;
  }
  .fields label {
    display: grid;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 650;
  }
  .fields .wide {
    grid-column: 1 / -1;
  }
  .fields :is(input, select, textarea) {
    inline-size: 100%;
    min-height: 36px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    background: var(--paper);
    color: var(--ink);
    padding: 6px 9px;
    font-weight: 400;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .fields :is(input, select, textarea):hover {
    border-color: var(--line-strong);
  }
  .fields :is(input, select, textarea):focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  textarea {
    font-family: ui-monospace, monospace;
    field-sizing: content;
    min-block-size: 6lh;
  }
  [aria-invalid="true"] {
    border-color: var(--danger);
  }
  .errors {
    margin: 0;
    padding-inline-start: 1.2em;
    color: var(--danger);
    font-size: 12.5px;
    font-weight: 560;
  }
</style>
