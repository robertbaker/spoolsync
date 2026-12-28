<script lang="ts">
  import {
    hasServiceCapability,
    SOURCE_IDS,
    SOURCE_LABELS,
    WRITABLE_SOURCE_IDS,
    type LoadResult,
    type SourceId,
    type WritableSourceId,
  } from "@spoolsync/core/core/model";
  import {
    createEmptyInventory,
    detectInventorySources,
    ImportQueue,
    loadInventoryFile,
    MAX_IMPORT_BATCH,
    type ImportTask,
  } from "@spoolsync/core/workflow";
  import {
    acceptAllFiles,
    SERVICE_VIEWS,
    serviceView,
  } from "@spoolsync/web-shared/features/services/services";
  import { onMount } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr, trNumber } from "../../i18n";
  import { browserHistoryStorage } from "../insights/browser-storage";
  import { reconcileHistory } from "../insights/history";
  import { readPreferences, updatePreferences } from "../settings/preferences";
  import { changedConnectionSource, CONNECTION_CHANGED } from "./connection-events";
  import { forgetFile, readFileHistory, recordFile } from "./file-history-storage";
  import FileHistoryReminder from "./FileHistoryReminder.svelte";
  import { focusHeading } from "./focus-heading";
  import ImportMapper from "./ImportMapper.svelte";
  import { clearLoadResult, readLoadResult, saveLoadResult } from "./inventory-storage";
  import { isMappableFile } from "./load-import-mapper";
  import {
    markSourceUsed,
    orderByRecent,
    readRecentSources,
    shouldAutoFetch,
  } from "./load-sources";
  import { announceChange, INVENTORIES_CHANGED_EVENT, LoadState } from "./load-state";
  import LoadImportQueue from "./LoadImportQueue.svelte";
  import LoadServiceFiles from "./LoadServiceFiles.svelte";
  import {
    clearSampleData,
    isSampleInventory,
    sampleInventories,
    saveSampleInventories,
  } from "./sample-data";
  import {
    BROWSER_API_SOURCES,
    SERVER_CONNECTIONS,
    type ServerConnectionService,
  } from "./server-connections";
  import ServerConnection from "./ServerConnection.svelte";
  import SpoolmanConnection from "./SpoolmanConnection.svelte";
  import TigertagConnection from "./TigertagConnection.svelte";

  let inventories = $state<LoadResult[]>([]);
  // Tasks are replaced, never mutated, so a raw array keeps files and results out of deep proxies.
  let imports = $state.raw<readonly ImportTask<File>[]>([]);
  let isDragging = $state(false);
  let isProcessing = $state(false);
  let fileInput = $state<HTMLInputElement>();
  let mapperTask = $state.raw<ImportTask<File> | null>(null);
  let fileHistory = $state(readFileHistory());
  // Recently used services go first. Ordered once here so the lists never shift under the cursor.
  const recentSources = readRecentSources();
  const fileServices = orderByRecent(
    SERVICE_VIEWS.filter((service) => service.formats.length > 0),
    recentSources,
    (service) => service.id,
  );
  /** Connections beside Spoolman; `server` is null for TigerTag, which has its own sign-in form. */
  const otherConnections = orderByRecent<{
    source: SourceId;
    server: ServerConnectionService | null;
  }>(
    [
      ...Object.values(SERVER_CONNECTIONS).map((server) => ({ source: server.source, server })),
      { source: "tigertag", server: null },
    ],
    recentSources,
    (entry) => entry.source,
  );
  // Auto-fetch runs once per visit to this screen, for connected services that were not loaded.
  const autoFetchAtOpen = readPreferences().autoFetch === true;
  const loadedAtOpen = new Set(SOURCE_IDS.filter((source) => readLoadResult(source) !== null));
  let autoFetch = $state(autoFetchAtOpen);
  const loadedSources = $derived(new Set(inventories.map((inventory) => inventory.source)));
  const loads = new LoadState({ clearLoadResult, readLoadResult, saveLoadResult });
  let mounted = false;
  const queue = new ImportQueue<File>({
    revisions: loads,
    detect: detectInventorySources,
    load: loadInventoryFile,
    canMap: isMappableFile,
    store: storeInventory,
    loaded: rememberFile,
    publish: (tasks, processing) => {
      imports = tasks;
      isProcessing = processing;
    },
  });

  /** Writable services that can start from nothing, so missing spools can be added to them. */
  const emptyTargets = WRITABLE_SOURCE_IDS.filter((source) =>
    hasServiceCapability(source, "file-import"),
  );
  let emptySource = $state<WritableSourceId | "">("");
  let emptyStatus = $state("");
  let sampleStatus = $state("");
  const availableEmptyTargets = $derived(
    emptyTargets.filter((source) => !inventories.some((inventory) => inventory.source === source)),
  );
  const showingSamples = $derived(isSampleInventory(inventories));

  let totalSpools = $derived(
    inventories.reduce((total, inventory) => total + inventory.spools.length, 0),
  );

  function refreshInventories(): void {
    inventories = SOURCE_IDS.flatMap((source) => {
      const result = readLoadResult(source);
      return result ? [result] : [];
    });
  }

  onMount(() => {
    mounted = true;
    refreshInventories();
    void applySampleLink();
    function invalidateConnection(event: Event): void {
      const source = changedConnectionSource(event);
      for (const api of BROWSER_API_SOURCES)
        if (!source || source === api) loads.invalidateApi(api);
      refreshInventories();
    }
    document.addEventListener(INVENTORIES_CHANGED_EVENT, refreshInventories);
    document.addEventListener(CONNECTION_CHANGED, invalidateConnection);
    return () => {
      mounted = false;
      queue.dispose();
      document.removeEventListener(INVENTORIES_CHANGED_EVENT, refreshInventories);
      document.removeEventListener(CONNECTION_CHANGED, invalidateConnection);
    };
  });

  /** A reminder for next time: name, size, and count only, never the contents. */
  function rememberFile(file: File, result: LoadResult): void {
    recordFile(result.source, {
      name: file.name,
      size: file.size,
      spools: result.spools.length,
      loadedAt: new Date().toISOString(),
    });
    fileHistory = readFileHistory();
    markSourceUsed(result.source);
  }

  function storeInventory(result: LoadResult): void {
    const saved = saveLoadResult(result);
    announceChange();
    // Record the stock trend and "since your last visit" snapshot at load time, as the Astro page did.
    refreshInventories();
    reconcileHistory(inventories, browserHistoryStorage);
    if (!saved) {
      throw new Error(tr("app.load.msg.noSave"));
    }
  }

  function loadApiResult(result: LoadResult, revision: number): boolean {
    if (!mounted || !loads.isCurrent(result.source, revision, "api")) return false;
    storeInventory(result);
    markSourceUsed(result.source);
    return true;
  }

  function addFiles(files: FileList | File[] | null | undefined, forcedSource?: SourceId): void {
    if (files) queue.add(files, forcedSource);
  }

  function onFileChange(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    addFiles(input.files);
    input.value = "";
  }

  function onDrop(event: DragEvent): void {
    event.preventDefault();
    isDragging = false;
    addFiles(event.dataTransfer?.files);
  }

  function unload(source: SourceId): void {
    loads.unload(source);
    void focusHeading("loaded-title");
  }

  function unloadAll(): void {
    for (const inventory of inventories) {
      loads.unload(inventory.source);
    }
    void focusHeading("loaded-title");
  }

  async function copyDemoLink(): Promise<void> {
    const url = `${location.origin}${location.pathname}#/load?sample=1`;
    try {
      await navigator.clipboard.writeText(url);
      sampleStatus = tr("app.sample.copied");
    } catch {
      sampleStatus = tr("app.sample.copyFailed");
    }
  }

  async function startEmpty(): Promise<void> {
    const source = emptySource;
    if (!source) return;
    const revision = loads.nextRevision(source);
    try {
      const result = await createEmptyInventory(source);
      if (!mounted || !loads.isCurrent(source, revision)) return;
      storeInventory(result);
      emptySource = "";
      emptyStatus = tr("app.load.msg.emptyReady", { service: SOURCE_LABELS[source] });
    } catch (error) {
      if (!mounted || !loads.isCurrent(source, revision)) return;
      emptyStatus = error instanceof Error ? error.message : tr("app.load.msg.emptyFailed");
    }
  }

  /** Loads the sample inventories, only when nothing is loaded so real data is never replaced. */
  async function loadSamples(): Promise<boolean> {
    if (inventories.length) {
      sampleStatus = tr("app.load.msg.samplesOnlyEmpty");
      return false;
    }
    const results = await sampleInventories();
    if (!mounted || inventories.length) return false;
    for (const result of results) loads.nextRevision(result.source);
    if (!saveSampleInventories(results)) {
      sampleStatus = tr("app.load.msg.samplesNoSave");
      return false;
    }
    announceChange();
    sampleStatus = tr("app.load.msg.samplesLoaded");
    return true;
  }

  /**
   * `#/load?sample=1` (the site's "Try sample data" link) loads the samples once, then drops the
   * flag.
   */
  async function applySampleLink(): Promise<void> {
    const [route, query = ""] = location.hash.slice(2).split("?");
    const params = new URLSearchParams(query);
    if (params.get("sample") !== "1") return;
    params.delete("sample");
    const rest = params.toString();
    history.replaceState(
      null,
      "",
      `${location.pathname}${location.search}#/${route}${rest ? `?${rest}` : ""}`,
    );
    await loadSamples();
  }

  function removeSamples(): void {
    const sources = inventories.map((inventory) => inventory.source);
    for (const source of sources) loads.nextRevision(source);
    clearSampleData(sources);
    announceChange();
    sampleStatus = tr("app.load.msg.samplesCleared");
  }

  function forgetLastFile(source: SourceId): void {
    forgetFile(source);
    fileHistory = readFileHistory();
  }

  function setAutoFetch(enabled: boolean): void {
    autoFetch = enabled;
    updatePreferences({ autoFetch: enabled || undefined });
  }
</script>

<section class="load-screen" aria-labelledby="load-title">
  <header class="load-heading">
    <div>
      <h1 id="load-title">{tr("app.page.loadInventories")}</h1>
      <p>{tr("app.load.intro")}</p>
    </div>
    <div class="button-row">
      <a class="button secondary" href="#/inventory">{tr("app.load.back")}</a>
      {#if inventories.length >= 2}
        <a class="button" href="#/review">{tr("app.load.review")}</a>
      {/if}
    </div>
  </header>

  <div class="intake-layout">
    <section class="intake-card file-choice" aria-labelledby="file-choice-title">
      <header class="choice-heading">
        <div>
          <h2 id="file-choice-title">{tr("app.load.file.title")}</h2>
          <p>{tr("app.load.file.hint")}</p>
        </div>
      </header>
      <div
        class="dropzone"
        class:dragging={isDragging}
        role="region"
        ondragover={(event) => {
          event.preventDefault();
          isDragging = true;
        }}
        ondragleave={() => (isDragging = false)}
        ondrop={onDrop}
        aria-label={tr("app.load.drop.area")}
      >
        <div class="drop-icon" aria-hidden="true">↑</div>
        <h3>{tr("app.load.drop.title")}</h3>
        <p>{tr("app.load.drop.limits", { count: MAX_IMPORT_BATCH })}</p>
        <ButtonRoot class="secondary-action" onclick={() => fileInput?.click()}>
          {tr("app.load.drop.choose")}
        </ButtonRoot>
        <input
          bind:this={fileInput}
          class="visually-hidden"
          type="file"
          multiple
          accept={acceptAllFiles()}
          onchange={onFileChange}
          aria-label={tr("app.load.drop.input")}
        />
      </div>
      <FileHistoryReminder history={fileHistory} loaded={loadedSources} onForget={forgetLastFile} />
    </section>

    <section class="intake-card spoolman-choice" aria-label={tr("app.load.spoolmanCard")}>
      <SpoolmanConnection
        autoFetch={shouldAutoFetch("spoolman", autoFetchAtOpen, loadedAtOpen)}
        onFetchStart={() => loads.nextRevision("spoolman")}
        onLoaded={loadApiResult}
      />
    </section>
  </div>

  <div class="auto-fetch">
    <label>
      <input
        type="checkbox"
        checked={autoFetch}
        aria-describedby="auto-fetch-hint"
        onchange={(event) => setAutoFetch(event.currentTarget.checked)}
      />
      <span>{tr("app.load.autoFetch")}</span>
    </label>
    <p id="auto-fetch-hint">
      {tr("app.load.autoFetchHint")}
    </p>
  </div>

  <section class="start-options" aria-labelledby="start-options-title">
    <h2 id="start-options-title">{tr("app.load.start.title")}</h2>
    {#if availableEmptyTargets.length}
      <form
        class="start-empty"
        onsubmit={(event) => {
          event.preventDefault();
          void startEmpty();
        }}
      >
        <label>
          <span>{tr("app.load.start.empty")}</span>
          <select bind:value={emptySource}>
            <option value="">{tr("app.load.start.chooseService")}</option>
            {#each availableEmptyTargets as source (source)}
              <option value={source}>{serviceView(source).fullName}</option>
            {/each}
          </select>
        </label>
        <ButtonRoot class="secondary-action" type="submit" disabled={!emptySource}>
          {tr("app.load.start.emptyButton")}
        </ButtonRoot>
      </form>
      <p class="start-hint">{tr("app.load.start.emptyHint")}</p>
      {#if emptySource}
        <p class="start-hint">{serviceView(emptySource).how}</p>
      {/if}
    {/if}
    <p class="start-status" role="status">{emptyStatus}</p>
    {#if showingSamples}
      <p class="start-hint">{tr("app.load.start.sampleActive")}</p>
      <div class="button-row">
        <ButtonRoot class="secondary-action" onclick={() => void copyDemoLink()}>
          {tr("app.sample.copy")}
        </ButtonRoot>
        <ButtonRoot class="secondary-action" onclick={removeSamples}>
          {tr("app.load.start.clearSamples")}
        </ButtonRoot>
      </div>
    {:else if inventories.length === 0}
      <ButtonRoot class="secondary-action" onclick={() => void loadSamples()}>
        {tr("app.load.start.trySamples")}
      </ButtonRoot>
      <p class="start-hint">{tr("app.load.start.samplesHint")}</p>
    {/if}
    <p class="start-status" role="status">{sampleStatus}</p>
  </section>

  <section class="other-connections" aria-labelledby="other-connections-title">
    <h2 id="other-connections-title">{tr("app.load.other.title")}</h2>
    {#each otherConnections as entry (entry.source)}
      <Collapsible.Root class="supported-services connection-disclosure">
        <Collapsible.Trigger class="supported-services-trigger">
          <span>{SOURCE_LABELS[entry.source]}</span>
          <span class="disclosure-chevron" aria-hidden="true">▾</span>
        </Collapsible.Trigger>
        <Collapsible.Panel class="supported-services-panel">
          <p class="start-hint connection-hint">{serviceView(entry.source).how}</p>
          {#if entry.server}
            {@const service = entry.server}
            <ServerConnection
              {service}
              autoFetch={shouldAutoFetch(service.source, autoFetchAtOpen, loadedAtOpen)}
              onFetchStart={() => loads.nextRevision(service.source)}
              onLoaded={loadApiResult}
            />
          {:else}
            <TigertagConnection
              autoFetch={shouldAutoFetch("tigertag", autoFetchAtOpen, loadedAtOpen)}
              onFetchStart={() => loads.nextRevision("tigertag")}
              onLoaded={loadApiResult}
            />
          {/if}
        </Collapsible.Panel>
      </Collapsible.Root>
    {/each}
  </section>

  <Collapsible.Root class="supported-services">
    <Collapsible.Trigger class="supported-services-trigger">
      <span>{tr("app.load.formats")}</span>
      <span class="disclosure-chevron" aria-hidden="true">▾</span>
    </Collapsible.Trigger>
    <Collapsible.Panel class="supported-services-panel">
      <LoadServiceFiles
        services={fileServices}
        loaded={loadedSources}
        onFiles={(source, files) => addFiles(files, source)}
      />
    </Collapsible.Panel>
  </Collapsible.Root>

  {#if imports.length}
    <LoadImportQueue
      tasks={imports}
      {isProcessing}
      onMap={(task) => (mapperTask = task)}
      onChoose={(task, source) => queue.choose(task, source)}
      onClear={() => queue.clearFinished()}
    />
  {/if}

  <section class="loaded-section" aria-labelledby="loaded-title">
    <div class="section-heading">
      <div>
        <h2 id="loaded-title">{tr("app.load.loaded.title")}</h2>
        <p>
          {tr("app.load.loaded.summary", { services: inventories.length, spools: totalSpools })}
        </p>
      </div>
      {#if totalSpools}
        <div class="button-row">
          <a class="text-action" href="#/inventory">
            {tr("app.nav.inventory")} <span aria-hidden="true">→</span>
          </a>
          <a class="text-action" href="#/tools">
            {tr("app.load.loaded.check")} <span aria-hidden="true">→</span>
          </a>
          {#if inventories.length > 1}
            <ButtonRoot class="unload-action" onclick={unloadAll}>
              {tr("palette.unload")}
            </ButtonRoot>
          {/if}
        </div>
      {/if}
    </div>

    {#if inventories.length === 0}
      <div class="empty-state">
        <p>{tr("app.load.loaded.emptyTitle")}</p>
        <span>{tr("app.load.loaded.emptyHint")}</span>
      </div>
    {:else}
      <ul class="inventory-list">
        {#each inventories as inventory (inventory.source)}
          <li class="inventory-row">
            <div class="service-mark" aria-hidden="true">
              {SOURCE_LABELS[inventory.source].slice(0, 1)}
            </div>
            <div class="inventory-name">
              <strong>{SOURCE_LABELS[inventory.source]}</strong>
              <span>
                {trNumber(inventory.spools.length)}
                {tr("app.ins.spoolsNoun", { count: inventory.spools.length })}{inventory.warnings
                  .length
                  ? ` · ${tr("app.load.loaded.notes", { count: inventory.warnings.length })}`
                  : ""}
              </span>
            </div>
            <ButtonRoot
              class="unload-action"
              onclick={() => unload(inventory.source)}
              aria-label={tr("app.load.loaded.unloadLabel", {
                service: SOURCE_LABELS[inventory.source],
              })}
            >
              {tr("app.load.loaded.unload")}
            </ButtonRoot>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if inventories.length > 0}
    <div class="apply-sticky" data-print="hide">
      <p>{inventories.length === 1 ? tr("stepper.review.one") : tr("stepper.review.ready")}</p>
      <div class="button-row">
        <ButtonRoot
          class="button secondary"
          onclick={() => {
            location.hash = "#/inventory";
          }}
        >
          {tr("app.nav.inventory")}
        </ButtonRoot>
        {#if inventories.length >= 2}
          <ButtonRoot
            class="button"
            onclick={() => {
              location.hash = "#/review";
            }}
          >
            {tr("app.nav.review")}
          </ButtonRoot>
        {/if}
      </div>
    </div>
  {/if}
</section>

{#if mapperTask}
  {@const task = mapperTask}
  <ImportMapper
    file={task.file}
    replacesSpoolman={loadedSources.has("spoolman")}
    onLoad={(csv) => void queue.loadText(task, "spoolman", csv)}
    onClose={() => (mapperTask = null)}
  />
{/if}

<style>
  .load-screen {
    --soft: var(--canvas);
    color: var(--ink);
  }
  .apply-sticky {
    position: static;
    margin-block-start: 1.6rem;
  }
  .load-heading,
  .section-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
  }
  .load-heading {
    align-items: center;
    flex-wrap: wrap;
    margin-block-end: 2rem;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: clamp(1.8rem, 3.2vw, 2.65rem);
    font-weight: 680;
    letter-spacing: -0.045em;
    line-height: 1.08;
  }
  .load-heading p,
  .section-heading p {
    color: var(--muted);
    font-size: 0.94rem;
    margin-block-start: 0.55rem;
  }
  h2 {
    font-size: 1.08rem;
    font-weight: 640;
    letter-spacing: -0.02em;
  }
  .intake-layout {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  .intake-card {
    display: flex;
    flex-direction: column;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    min-width: 0;
    padding: clamp(1.1rem, 2.2vw, 1.5rem);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  .intake-card:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .choice-heading {
    align-items: start;
    display: flex;
    gap: 0.8rem;
    margin-block-end: 1rem;
    min-height: 48px;
  }
  .choice-heading p {
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.45;
    margin-block-start: 0.3rem;
  }
  .spoolman-choice {
    justify-content: space-between;
  }
  .spoolman-choice :global(> *) {
    margin: 0;
  }
  .dropzone {
    align-items: center;
    background:
      radial-gradient(
        circle at 50% 0%,
        color-mix(in oklab, var(--primary) 6%, transparent),
        transparent 62%
      ),
      var(--surface-subtle);
    border: 1.5px dashed var(--line-strong);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    min-height: 270px;
    padding: 2rem;
    text-align: center;
    transition:
      background-color 180ms var(--ease-out),
      border-color 180ms var(--ease-out),
      box-shadow 180ms var(--ease-out),
      scale 180ms var(--ease-out);
  }
  .dropzone:has(:global(.secondary-action:hover)),
  .dropzone:has(:global(.secondary-action:focus-visible)) {
    border-color: var(--primary);
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }
  .dropzone.dragging {
    background: var(--accent-soft);
    border-color: var(--primary);
    box-shadow: 0 0 0 4px var(--ring);
    scale: 1.01;
  }
  .drop-icon {
    align-items: center;
    border: 1px solid color-mix(in oklab, var(--primary) 26%, var(--line));
    border-radius: var(--radius-md);
    corner-shape: squircle;
    color: var(--accent-text);
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    display: grid;
    font-size: 1.8rem;
    font-weight: 500;
    height: 52px;
    margin-block-end: 1rem;
    width: 52px;
  }
  .dropzone h3 {
    font-size: 1.2rem;
    font-weight: 700;
    margin: 0;
  }
  .dropzone p {
    color: var(--muted);
    font-size: 0.88rem;
    margin-block: 0.45rem 1.15rem;
  }
  :global(.secondary-action) {
    align-items: center;
    border-radius: 10px;
    corner-shape: squircle;
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.9rem;
    font-weight: 650;
    gap: 0.55rem;
    justify-content: center;
    min-height: 44px;
    padding: 0.65rem 1.1rem;
    text-decoration: none;
    background: var(--ink);
    border: 1px solid var(--ink);
    color: var(--paper);
    transition: opacity 120ms ease;
  }
  :global(.secondary-action:hover) {
    opacity: 0.88;
  }
  :global(.secondary-action:disabled) {
    cursor: not-allowed;
    opacity: 0.55;
    background: var(--secondary);
    border-color: var(--line);
    color: var(--muted);
  }
  :global(.secondary-action:focus-visible),
  :global(.text-action:focus-visible),
  :global(.unload-action:focus-visible),
  :global(.choice-button:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .other-connections,
  .start-options {
    margin-block-start: 1.6rem;
  }
  .start-options {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    display: grid;
    gap: 0.65rem;
    justify-items: start;
    padding: 1.1rem 1.25rem;
  }
  .start-options h2 {
    font-size: 0.98rem;
    margin: 0;
  }
  .start-empty {
    align-items: end;
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
  .start-empty label {
    display: grid;
    font-size: 0.82rem;
    font-weight: 640;
    gap: 0.35rem;
  }
  .start-empty select {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    min-height: 40px;
    padding-block: 0.5rem;
    padding-inline-start: 0.75rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .start-empty select:hover {
    border-color: var(--line-strong);
  }
  .start-empty select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .start-hint {
    color: var(--muted);
    font-size: 0.79rem;
    line-height: 1.45;
    margin: 0;
  }
  .start-status {
    color: var(--muted);
    font-size: 0.8rem;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .start-status:empty {
    display: none;
  }
  .other-connections {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .other-connections h2 {
    flex: 0 0 100%;
    font-size: 0.98rem;
    margin: 0 0 0.1rem;
  }
  .other-connections :global(.connection-disclosure) {
    border: 0;
    margin-block-start: 0;
    padding: 0;
  }
  .other-connections :global(.connection-disclosure[data-state="open"]) {
    flex: 0 0 100%;
  }
  .other-connections :global(.supported-services-panel) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 14px;
    margin-block-start: 0.6rem;
    padding: 1rem 1.1rem;
  }
  .connection-hint {
    margin-block-end: 0.75rem;
  }
  :global(.supported-services) {
    border-block-start: 1px solid var(--line);
    margin-block-start: 1.6rem;
    padding-block-start: 1rem;
  }
  :global(.supported-services-trigger) {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 38px;
    padding: 0.35rem 0.85rem;
    font-size: 0.84rem;
    font-weight: 620;
    transition:
      border-color 0.15s ease,
      background 0.15s ease;
  }
  :global(.supported-services-trigger:hover) {
    border-color: var(--line-strong);
    background: var(--accent-soft);
  }
  :global(.supported-services-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .disclosure-chevron {
    color: var(--muted);
    font-size: 0.85rem;
    transition: rotate 0.18s ease;
  }
  :global(.supported-services[data-state="open"]) .disclosure-chevron {
    rotate: 180deg;
  }
  :global(.supported-services-panel[hidden]) {
    display: none;
  }
  .auto-fetch {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 14px;
    display: grid;
    gap: 0.3rem;
    margin-block-start: 1rem;
    padding: 0.85rem 1rem;
  }
  .auto-fetch label {
    align-items: start;
    cursor: pointer;
    display: flex;
    font-size: 0.86rem;
    font-weight: 640;
    gap: 0.6rem;
  }
  .auto-fetch input {
    accent-color: var(--primary);
    block-size: 1rem;
    flex: 0 0 1rem;
    margin-block-start: 0.15rem;
  }
  .auto-fetch input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .auto-fetch p {
    color: var(--muted);
    font-size: 0.77rem;
    line-height: 1.45;
    padding-inline-start: 1.6rem;
  }
  .loaded-section {
    border-block-start: 1px solid var(--line);
    margin-block-start: 2.4rem;
    padding-block-start: 1.45rem;
  }
  .inventory-list {
    list-style: none;
    margin: 1rem 0 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    overflow: clip;
  }
  .inventory-row {
    align-items: center;
    display: flex;
    gap: 0.85rem;
    min-height: 68px;
    padding: 0.85rem 1.1rem;
    transition: background-color 140ms var(--ease-out);
  }
  .inventory-row + .inventory-row {
    border-block-start: 1px solid var(--line);
  }
  .inventory-row:hover {
    background: color-mix(in oklab, var(--secondary) 55%, var(--paper));
  }
  .inventory-name {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.18rem;
    min-width: 0;
  }
  .inventory-name strong {
    font-size: 0.9rem;
    font-weight: 620;
    overflow-wrap: anywhere;
  }
  .inventory-name > span {
    color: var(--muted);
    font-size: 0.8rem;
  }
  :global(.choice-button) {
    align-items: center;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 9px;
    color: var(--ink);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.82rem;
    gap: 0.65rem;
    min-height: 40px;
    padding: 0.45rem 0.7rem;
  }
  :global(.choice-button:hover) {
    border-color: var(--primary);
  }
  :global(.text-action) {
    background: none;
    border: 0;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 640;
    padding: 0.4rem 0;
    text-decoration: none;
  }
  .service-mark {
    align-items: center;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    color: var(--ink);
    display: grid;
    flex: 0 0 40px;
    font-size: 1rem;
    font-weight: 700;
    height: 40px;
    justify-content: center;
  }
  :global(.unload-action) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    min-height: 36px;
    padding: 0.4rem 0.8rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  :global(.unload-action:hover) {
    border-color: var(--danger);
    color: var(--danger);
    background: color-mix(in oklab, var(--danger) 8%, var(--paper));
  }
  .empty-state {
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 14px;
    corner-shape: squircle;
    background: var(--paper);
    color: var(--muted);
    display: flex;
    flex-direction: column;
    margin-top: 1rem;
    justify-content: center;
    padding: 1.25rem;
    text-align: center;
  }
  .empty-state p {
    color: var(--ink);
    font-size: 0.94rem;
    font-weight: 650;
    margin: 0 0 0.35rem;
  }
  .empty-state > span:last-child {
    font-size: 0.84rem;
  }
  @media (max-width: 960px) {
    .intake-layout {
      grid-template-columns: 1fr;
    }
    .dropzone {
      min-height: 220px;
      padding: 1.5rem 1.25rem;
    }
  }
  @media (max-width: 680px) {
    .load-heading {
      align-items: start;
      flex-direction: column;
      margin-block-end: 1.25rem;
    }
    .section-heading {
      align-items: start;
      flex-wrap: wrap;
    }
    .start-empty,
    .start-empty label,
    .start-empty select {
      inline-size: 100%;
    }
    .start-empty :global(.secondary-action) {
      flex: 1 1 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      scroll-behavior: auto !important;
      transition-duration: 0.01ms !important;
    }
  }
</style>
