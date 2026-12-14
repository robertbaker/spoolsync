<script lang="ts">
  import { tr, trNumber } from "../lib/i18n";
  import { onMount } from "svelte";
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
    loadInventoryFile,
    type DetectedInventory,
  } from "@spoolsync/core/workflow";
  import {
    clearLoadResult,
    forgetFile,
    readFileHistory,
    readLoadResult,
    recordFile,
    saveLoadResult,
  } from "~/lib/browser/storage";
  import { readPreferences, updatePreferences } from "~/lib/preferences";
  import { clearSampleData, isSampleInventory, sampleInventories, saveSampleInventories } from "~/lib/sample-data";
  import { acceptAllFiles, SERVICE_VIEWS, serviceView } from "~/lib/services";
  import { changedConnectionSource, CONNECTION_CHANGED } from "~/scripts/connections/events";
  import { isMappableFile } from "../lib/load-import-mapper";
  import { markSourceUsed, orderByRecent, readRecentSources, shouldAutoFetch } from "../lib/load-sources";
  import { BROWSER_API_SOURCES, SERVER_CONNECTIONS, type ServerConnectionService } from "../lib/server-connections";
  import FileHistoryReminder from "./FileHistoryReminder.svelte";
  import ImportMapper from "./ImportMapper.svelte";
  import LoadFilePreview from "./LoadFilePreview.svelte";
  import LoadServiceFiles from "./LoadServiceFiles.svelte";
  import ServerConnection from "./ServerConnection.svelte";
  import SpoolmanConnection from "./SpoolmanConnection.svelte";
  import TigertagConnection from "./TigertagConnection.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";
  import { browserHistoryStorage } from "../lib/insights-browser";
  import { reconcileHistory } from "../lib/insights-history";
  import { announceChange, INVENTORIES_CHANGED_EVENT, LoadState } from "~/scripts/load/state";

  const MAX_FILE_BYTES = 20 * 1024 * 1024;
  const MAX_FILES_PER_BATCH = 12;
  type ImportStatus = "queued" | "reading" | "choice" | "loaded" | "error";
  type ImportTask = {
    id: number;
    file: File;
    status: ImportStatus;
    message?: string;
    source?: SourceId;
    candidates?: DetectedInventory[];
    spoolCount?: number;
    warningCount?: number;
    /** Chosen from one service's own picker, so detection is skipped. */
    forcedSource?: SourceId;
    /** No format was detected, but the column mapper can read the file. */
    mappable?: boolean;
    /** What was loaded, for the collapsed preview and import report. Not proxied. */
    result?: LoadResult;
  };

  let inventories = $state<LoadResult[]>([]);
  // Tasks are replaced, never mutated, so a raw array keeps files and results out of deep proxies.
  let imports = $state.raw<ImportTask[]>([]);
  let isDragging = $state(false);
  let isProcessing = $state(false);
  let fileInput = $state<HTMLInputElement>();
  let nextTaskId = 1;
  let mapperTask = $state.raw<ImportTask | null>(null);
  let fileHistory = $state(readFileHistory());
  // Recently used services go first. Ordered once here so the lists never shift under the cursor.
  const recentSources = readRecentSources();
  const fileServices = orderByRecent(
    SERVICE_VIEWS.filter((service) => service.formats.length > 0),
    recentSources,
    (service) => service.id,
  );
  /** Connections beside Spoolman; `server` is null for TigerTag, which has its own sign-in form. */
  const otherConnections = orderByRecent<{ source: SourceId; server: ServerConnectionService | null }>(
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
  // Keep binary input out of Svelte's reactive graph while an ambiguous format awaits a choice.
  const pendingInput = new Map<number, Uint8Array>();

  /** Writable services that can start from nothing, so missing spools can be added to them. */
  const emptyTargets = WRITABLE_SOURCE_IDS.filter((source) => hasServiceCapability(source, "file-import"));
  let emptySource = $state<WritableSourceId | "">("");
  let emptyStatus = $state("");
  let sampleStatus = $state("");
  const availableEmptyTargets = $derived(
    emptyTargets.filter((source) => !inventories.some((inventory) => inventory.source === source)),
  );
  const showingSamples = $derived(isSampleInventory(inventories));

  let totalSpools = $derived(inventories.reduce((total, inventory) => total + inventory.spools.length, 0));
  let pendingCount = $derived(
    imports.filter((task) => task.status === "queued" || task.status === "reading" || task.status === "choice").length,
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
      for (const api of BROWSER_API_SOURCES) if (!source || source === api) loads.invalidateApi(api);
      refreshInventories();
    }
    document.addEventListener(INVENTORIES_CHANGED_EVENT, refreshInventories);
    document.addEventListener(CONNECTION_CHANGED, invalidateConnection);
    return () => {
      mounted = false;
      pendingInput.clear();
      document.removeEventListener(INVENTORIES_CHANGED_EVENT, refreshInventories);
      document.removeEventListener(CONNECTION_CHANGED, invalidateConnection);
    };
  });

  function updateTask(id: number, update: Partial<ImportTask>): void {
    imports = imports.map((task) => task.id === id ? { ...task, ...update } : task);
  }

  function statusText(task: ImportTask): string {
    if (task.status === "loaded") return tr("app.load.status.loaded", { count: task.spoolCount ?? 0 });
    return tr(`app.load.status.${task.status}`);
  }

  async function loadAs(
    task: ImportTask,
    source: SourceId,
    started = loads.foreignRevision(source),
    mapped = false,
  ): Promise<void> {
    const input = pendingInput.get(task.id);
    if (!input) {
      updateTask(task.id, { status: "error", message: tr("app.load.msg.reread") });
      return;
    }

    updateTask(task.id, { status: "reading", source, message: undefined, mappable: false, result: undefined });
    const ticket = loads.startFileRead(source);
    try {
      const result = await loadInventoryFile(source, input);
      if (!mounted) return;
      if (!result.spools.length && result.warnings.length) {
        throw new Error(result.warnings.join(" "));
      }

      if (started !== loads.foreignRevision(source) || !loads.claimFileStore(source, ticket)) {
        throw new Error(tr("app.load.msg.changed", { service: SOURCE_LABELS[source] }));
      }
      storeInventory(result);
      // A reminder for next time: name, size, and count only, never the contents.
      recordFile(source, {
        name: task.file.name,
        size: task.file.size,
        spools: result.spools.length,
        loadedAt: new Date().toISOString(),
      });
      fileHistory = readFileHistory();
      markSourceUsed(source);
      const notes = result.warnings.length
        ? tr("app.load.msg.notes", { count: result.warnings.length })
        : "";
      updateTask(task.id, {
        status: "loaded",
        source,
        spoolCount: result.spools.length,
        warningCount: result.warnings.length,
        result,
        message: [mapped ? tr("app.load.msg.mapped") : "", notes].filter(Boolean).join(" ") || undefined,
      });
    } catch (error) {
      if (!mounted) return;
      updateTask(task.id, {
        status: "error",
        source,
        message: error instanceof Error ? error.message : tr("app.load.msg.unreadable"),
      });
    } finally {
      pendingInput.delete(task.id);
    }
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

  async function processQueue(): Promise<void> {
    if (!mounted || isProcessing) return;
    isProcessing = true;
    try {
      for (const task of imports) {
        if (!mounted) return;
        if (task.status !== "queued") continue;
        if (task.file.size > MAX_FILE_BYTES) {
          updateTask(task.id, {
            status: "error",
            message: tr("app.load.msg.tooBig"),
          });
          continue;
        }

        updateTask(task.id, { status: "reading" });
        const revisions = new Map(SOURCE_IDS.map((source) => [source, loads.foreignRevision(source)]));
        try {
          const input = new Uint8Array(await task.file.arrayBuffer());
          if (!mounted) return;
          if (task.forcedSource) {
            pendingInput.set(task.id, input);
            await loadAs(task, task.forcedSource, revisions.get(task.forcedSource));
            continue;
          }
          const candidates = await detectInventorySources(task.file.name, input);
          if (!mounted) return;
          if (candidates.length === 0) {
            const mappable = isMappableFile(task.file.name);
            updateTask(task.id, {
              status: "error",
              mappable,
              message: mappable
                ? tr("app.load.msg.unknownMappable")
                : tr("app.load.msg.unknown"),
            });
            continue;
          }

          pendingInput.set(task.id, input);
          if (candidates.length > 1) {
            updateTask(task.id, {
              status: "choice",
              candidates,
              message: tr("app.load.msg.ambiguous"),
            });
            break;
          }

          const { source } = candidates[0]!;
          await loadAs(task, source, revisions.get(source));
        } catch (error) {
          updateTask(task.id, {
            status: "error",
            message: error instanceof Error ? error.message : tr("app.load.msg.unreadable"),
          });
        }
      }
    } finally {
      isProcessing = false;
      if (mounted && !imports.some((task) => task.status === "choice") && imports.some((task) => task.status === "queued")) {
        queueMicrotask(() => void processQueue());
      }
    }
  }

  function addFiles(fileList: FileList | readonly File[] | null | undefined, forcedSource?: SourceId): void {
    if (!fileList?.length) return;
    const incoming = [...fileList];
    const active = imports.filter((task) => task.status === "queued" || task.status === "reading" || task.status === "choice").length;
    const room = Math.max(0, MAX_FILES_PER_BATCH - active);
    const accepted = incoming.slice(0, room);
    const rejected = incoming.slice(room);

    const tasks: ImportTask[] = accepted.map((file) => ({
      id: nextTaskId++,
      file,
      ...(forcedSource ? { forcedSource, source: forcedSource } : {}),
      status: file.size > MAX_FILE_BYTES ? "error" : "queued",
      message: file.size > MAX_FILE_BYTES
        ? tr("app.load.msg.tooBig")
        : undefined,
    }));
    for (const file of rejected) {
      tasks.push({
        id: nextTaskId++,
        file,
        status: "error",
        message: tr("app.load.msg.batch", { count: MAX_FILES_PER_BATCH }),
      });
    }
    imports = [...imports, ...tasks];
    void processQueue();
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

  async function chooseSource(task: ImportTask, source: SourceId): Promise<void> {
    await loadAs(task, source);
    void processQueue();
  }

  function unload(source: SourceId): void {
    loads.unload(source);
  }

  function unloadAll(): void {
    for (const inventory of inventories) {
      loads.unload(inventory.source);
    }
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

  /** `#/load?sample=1` (the site's "Try sample data" link) loads the samples once, then drops the flag. */
  async function applySampleLink(): Promise<void> {
    const [route, query = ""] = location.hash.slice(2).split("?");
    const params = new URLSearchParams(query);
    if (params.get("sample") !== "1") return;
    params.delete("sample");
    const rest = params.toString();
    history.replaceState(null, "", `${location.pathname}${location.search}#/${route}${rest ? `?${rest}` : ""}`);
    await loadSamples();
  }

  function removeSamples(): void {
    const sources = inventories.map((inventory) => inventory.source);
    for (const source of sources) loads.nextRevision(source);
    clearSampleData(sources);
    announceChange();
    sampleStatus = tr("app.load.msg.samplesCleared");
  }

  /** Loads the column mapper's Spoolman CSV through the same revisioned path as any other file. */
  async function loadMapped(task: ImportTask, csv: string): Promise<void> {
    pendingInput.set(task.id, new TextEncoder().encode(csv));
    await loadAs(task, "spoolman", loads.foreignRevision("spoolman"), true);
  }

  function forgetLastFile(source: SourceId): void {
    forgetFile(source);
    fileHistory = readFileHistory();
  }

  function setAutoFetch(enabled: boolean): void {
    autoFetch = enabled;
    updatePreferences({ autoFetch: enabled || undefined });
  }

  function clearImportHistory(): void {
    imports = imports.filter((task) => task.status === "queued" || task.status === "reading" || task.status === "choice");
  }
</script>

<section class="load-screen" aria-labelledby="load-title">
  <header class="page-heading">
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
        ondragover={(event) => { event.preventDefault(); isDragging = true; }}
        ondragleave={() => isDragging = false}
        ondrop={onDrop}
        aria-label={tr("app.load.drop.area")}
      >
        <div class="drop-icon" aria-hidden="true">↑</div>
        <h3>{tr("app.load.drop.title")}</h3>
        <p>{tr("app.load.drop.limits", { count: MAX_FILES_PER_BATCH })}</p>
        <ButtonRoot class="secondary-action" onclick={() => fileInput?.click()}>{tr("app.load.drop.choose")}</ButtonRoot>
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
      <form class="start-empty" onsubmit={(event) => { event.preventDefault(); void startEmpty(); }}>
        <label>
          <span>{tr("app.load.start.empty")}</span>
          <select bind:value={emptySource}>
            <option value="">{tr("app.load.start.chooseService")}</option>
            {#each availableEmptyTargets as source (source)}
              <option value={source}>{serviceView(source).fullName}</option>
            {/each}
          </select>
        </label>
        <ButtonRoot class="secondary-action" type="submit" disabled={!emptySource}>{tr("app.load.start.emptyButton")}</ButtonRoot>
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
        <ButtonRoot class="secondary-action" onclick={() => void copyDemoLink()}>{tr("app.sample.copy")}</ButtonRoot>
        <ButtonRoot class="secondary-action" onclick={removeSamples}>{tr("app.load.start.clearSamples")}</ButtonRoot>
      </div>
    {:else if inventories.length === 0}
      <ButtonRoot class="secondary-action" onclick={() => void loadSamples()}>{tr("app.load.start.trySamples")}</ButtonRoot>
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
      <LoadServiceFiles services={fileServices} loaded={loadedSources} onFiles={(source, files) => addFiles(files, source)} />
    </Collapsible.Panel>
  </Collapsible.Root>

  {#if imports.length}
    <section class="import-queue" aria-labelledby="queue-title">
      <div class="section-heading">
        <div>
          <h2 id="queue-title">{tr("app.load.queue.title")}</h2>
          <p role="status" aria-live="polite">{pendingCount ? tr("app.load.queue.pending", { count: pendingCount }) : tr("app.load.queue.done")}</p>
        </div>
        {#if pendingCount === 0}
          <ButtonRoot class="text-action" onclick={clearImportHistory}>{tr("app.load.queue.clear")}</ButtonRoot>
        {/if}
      </div>
      <ul class="activity-list">
        {#each imports as task (task.id)}
          <li class="activity-row" class:error-row={task.status === "error"}>
            <span class="activity-dot" class:active-dot={task.status === "reading"} class:success-dot={task.status === "loaded"} class:error-dot={task.status === "error"} aria-hidden="true"></span>
            <div class="activity-copy">
              <strong>{task.file.name}</strong>
              <span>{task.source ? SOURCE_LABELS[task.source] : statusText(task)}</span>
              {#if task.message}<p>{task.message}</p>{/if}
              {#if task.status === "error" && task.mappable}
                <div class="map-action">
                  <ButtonRoot class="choice-button" onclick={() => mapperTask = task}>{tr("app.load.queue.map")}</ButtonRoot>
                </div>
              {/if}
              {#if task.status === "loaded" && task.result}
                <LoadFilePreview result={task.result} fileName={task.file.name} />
              {/if}
              {#if task.status === "choice" && task.candidates}
                <fieldset class="source-choice">
                  <legend>{tr("app.load.queue.which")}</legend>
                  {#each task.candidates as candidate (candidate.source)}
                    <ButtonRoot
                      class="choice-button"
                      onclick={() => void chooseSource(task, candidate.source)}
                      disabled={isProcessing}
                    >
                      <span>{SOURCE_LABELS[candidate.source]}</span>
                      <span class="candidate-count">{trNumber(candidate.spoolCount)} {tr("app.ins.spoolsNoun", { count: candidate.spoolCount })}</span>
                    </ButtonRoot>
                  {/each}
                </fieldset>
              {/if}
            </div>
            <span class="activity-status" role="status">{statusText(task)}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="loaded-section" aria-labelledby="loaded-title">
    <div class="section-heading">
      <div>
        <h2 id="loaded-title">{tr("app.load.loaded.title")}</h2>
        <p>{tr("app.load.loaded.summary", { services: inventories.length, spools: totalSpools })}</p>
      </div>
      {#if totalSpools}
        <div class="button-row">
          <a class="text-action" href="#/inventory">{tr("app.nav.inventory")} <span aria-hidden="true">→</span></a>
          <a class="text-action" href="#/tools">{tr("app.load.loaded.check")} <span aria-hidden="true">→</span></a>
          {#if inventories.length > 1}
            <ButtonRoot class="unload-action" onclick={unloadAll}>{tr("palette.unload")}</ButtonRoot>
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
            <div class="service-mark" aria-hidden="true">{SOURCE_LABELS[inventory.source].slice(0, 1)}</div>
            <div class="inventory-name">
              <strong>{SOURCE_LABELS[inventory.source]}</strong>
              <span>{trNumber(inventory.spools.length)} {tr("app.ins.spoolsNoun", { count: inventory.spools.length })}{inventory.warnings.length ? ` · ${tr("app.load.loaded.notes", { count: inventory.warnings.length })}` : ""}</span>
            </div>
            <ButtonRoot class="unload-action" onclick={() => unload(inventory.source)} aria-label={tr("app.load.loaded.unloadLabel", { service: SOURCE_LABELS[inventory.source] })}>{tr("app.load.loaded.unload")}</ButtonRoot>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if inventories.length > 0}
    <div class="apply-sticky" data-print="hide">
      <p>{inventories.length === 1 ? tr("stepper.review.one") : tr("stepper.review.ready")}</p>
      <div class="button-row">
        <ButtonRoot class="button secondary" onclick={() => { location.hash = "#/inventory"; }}>{tr("app.nav.inventory")}</ButtonRoot>
        {#if inventories.length >= 2}
          <ButtonRoot class="button" onclick={() => { location.hash = "#/review"; }}>{tr("app.nav.review")}</ButtonRoot>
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
    onLoad={(csv) => void loadMapped(task, csv)}
    onClose={() => mapperTask = null}
  />
{/if}

<style>
  .load-screen { --soft: var(--canvas); color: var(--ink); }
  .page-heading, .section-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
  .page-heading { align-items: center; flex-wrap:wrap; margin-block-end: 2rem; }
  h1, h2, p { margin: 0; }
  h1 { font-size: clamp(1.8rem, 3.2vw, 2.65rem); font-weight: 680; letter-spacing: -.045em; line-height: 1.08; }
  .page-heading p, .section-heading p { color: var(--muted); font-size: .94rem; margin-block-start: .55rem; }
  h2 { font-size: 1.08rem; font-weight: 640; letter-spacing: -.02em; }
  .intake-layout { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
  .intake-card { display: flex; flex-direction: column; background: var(--paper); border: 1px solid var(--line); border-radius: 16px; min-width: 0; padding: clamp(1rem, 2vw, 1.4rem); }
  .choice-heading { align-items: start; display: flex; gap: .8rem; margin-block-end: 1rem; min-height: 48px; }
  .choice-heading p { color: var(--muted); font-size: .82rem; line-height: 1.45; margin-block-start: .3rem; }
  .spoolman-choice { justify-content: space-between; }
  .spoolman-choice :global(> *) { margin: 0; }
  .dropzone { align-items: center; background: var(--soft); border: 1.5px dashed var(--line-strong); border-radius: 18px; display: flex; flex: 1; flex-direction: column; justify-content: center; min-height: 270px; padding: 2rem; text-align: center; transition: background .18s ease, border-color .18s ease, transform .18s ease; }
  .dropzone:has(:global(.secondary-action:hover)), .dropzone:has(:global(.secondary-action:focus-visible)) { border-color: var(--primary); background: var(--accent-soft); }
  .dropzone.dragging { background: var(--accent-soft); border-color: var(--primary); transform: scale(1.01); }
  .drop-icon { align-items: center; border: 1px solid var(--line-strong); border-radius: 14px; corner-shape: squircle; color: var(--accent-text); background: var(--paper); display: grid; font-size: 1.8rem; font-weight: 500; height: 48px; margin-block-end: 1rem; width: 48px; }
  .dropzone h3 { font-size: 1.2rem; font-weight: 700; margin: 0; }
  .dropzone p { color: var(--muted); font-size: .88rem; margin-block: .45rem 1.15rem; }
  :global(.secondary-action) { align-items: center; border-radius: 10px; corner-shape: squircle; cursor: pointer; display: inline-flex; font: inherit; font-size: .9rem; font-weight: 650; gap: .55rem; justify-content: center; min-height: 44px; padding: .65rem 1.1rem; text-decoration: none; background: var(--ink); border: 1px solid var(--ink); color: var(--paper); transition: opacity 120ms ease; }
  :global(.secondary-action:hover) { opacity: .88; }
  :global(.secondary-action:disabled) { cursor: not-allowed; opacity: .55; background: var(--secondary); border-color: var(--line); color: var(--muted); }
  :global(.secondary-action:focus-visible), :global(.text-action:focus-visible), :global(.unload-action:focus-visible), :global(.choice-button:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  .other-connections, .start-options { margin-block-start: 1.6rem; }
  .start-options { display: grid; gap: .5rem; justify-items: start; }
  .start-options h2 { font-size: .98rem; margin: 0; }
  .start-empty { align-items: end; display: flex; flex-wrap: wrap; gap: .6rem; }
  .start-empty label { display: grid; font-size: .82rem; font-weight: 640; gap: .35rem; }
  .start-empty select { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .85rem; min-height: 42px; padding-block: .5rem; padding-inline-start: .75rem; }
  .start-hint { color: var(--muted); font-size: .79rem; line-height: 1.45; margin: 0; }
  .start-status { color: var(--muted); font-size: .8rem; margin: 0; }
  .start-status:empty { display: none; }
  .other-connections h2 { font-size: .98rem; margin: 0 0 .25rem; }
  .other-connections :global(.connection-disclosure) { border: 0; margin-block-start: .6rem; padding: 0; }
  .other-connections :global(.supported-services-panel) { background: var(--paper); border: 1px solid var(--line); border-radius: 14px; margin-block-start: .6rem; padding: 1rem 1.1rem; }
  .connection-hint { margin-block-end: .75rem; }
  :global(.supported-services) { border-block-start:1px solid var(--line); margin-block-start:1.6rem; padding-block-start:1rem; }
  :global(.supported-services-trigger) { border:1px solid var(--line); border-radius:8px; background:var(--paper); color:var(--ink); cursor:pointer; display:inline-flex; align-items:center; gap:.5rem; min-height:38px; padding:.35rem .85rem; font-size:.84rem; font-weight:620; transition:border-color .15s ease, background .15s ease; }
  :global(.supported-services-trigger:hover) { border-color:var(--line-strong); background:var(--accent-soft); }
  :global(.supported-services-trigger:focus-visible) { outline:2px solid var(--primary); outline-offset:2px; }
  .disclosure-chevron { color:var(--muted); font-size:.85rem; transition:transform .18s ease; }
  :global(.supported-services[data-state="open"]) .disclosure-chevron { transform:rotate(180deg); }
  :global(.supported-services-panel[hidden]) { display:none; }
  .auto-fetch { background: var(--paper); border: 1px solid var(--line); border-radius: 14px; display: grid; gap: .3rem; margin-block-start: 1rem; padding: .85rem 1rem; }
  .auto-fetch label { align-items: start; cursor: pointer; display: flex; font-size: .86rem; font-weight: 640; gap: .6rem; }
  .auto-fetch input { accent-color: var(--primary); block-size: 1rem; flex: 0 0 1rem; margin-block-start: .15rem; }
  .auto-fetch input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .auto-fetch p { color: var(--muted); font-size: .77rem; line-height: 1.45; padding-inline-start: 1.6rem; }
  .map-action { margin-block-start: .5rem; }
  .loaded-section, .import-queue { border-block-start: 1px solid var(--line); margin-block-start: 2.4rem; padding-block-start: 1.45rem; }
  .activity-list, .inventory-list { list-style: none; margin: 1rem 0 0; padding: 0; }
  .activity-row, .inventory-row { align-items: center; border-block-start: 1px solid var(--line); display: flex; gap: .85rem; min-height: 68px; padding: .8rem .25rem; }
  .activity-copy, .inventory-name { display: flex; flex: 1; flex-direction: column; gap: .18rem; min-width: 0; }
  .activity-copy strong, .inventory-name strong { font-size: .9rem; font-weight: 620; overflow-wrap: anywhere; }
  .activity-copy > span, .inventory-name > span { color: var(--muted); font-size: .8rem; }
  .activity-copy p { color: var(--muted); font-size: .82rem; margin-block-start: .3rem; }
  .activity-status { color: var(--muted); font-size: .78rem; white-space: nowrap; }
  .activity-dot { background: #d8d4cd; border-radius: 50%; flex: 0 0 9px; height: 9px; }
  .activity-dot.active-dot { animation: pulse 1.1s ease-in-out infinite alternate; background: var(--accent); }
  .activity-dot.success-dot { background: #44845d; }
  .activity-dot.error-dot { background: #b23b32; }
  .error-row .activity-copy > span { color: #a73931; }
  .source-choice { border: 0; display: flex; flex-wrap: wrap; gap: .45rem; margin: .75rem 0 .2rem; padding: 0; }
  .source-choice legend { color: var(--ink); font-size: .82rem; font-weight: 620; margin-block-end: .45rem; }
  :global(.choice-button) { align-items: center; background: var(--paper); border: 1px solid var(--line); border-radius: 9px; color: var(--ink); cursor: pointer; display: inline-flex; font: inherit; font-size: .82rem; gap: .65rem; min-height: 40px; padding: .45rem .7rem; }
  :global(.choice-button:hover) { border-color: var(--primary); }
  .candidate-count { color: var(--muted); font-size: .74rem; }
  :global(.text-action) { background: none; border: 0; color: var(--accent-text); cursor: pointer; font: inherit; font-size: .85rem; font-weight: 640; padding: .4rem 0; text-decoration: none; }
  .service-mark { align-items: center; background: var(--secondary); border-radius: 9px; color: var(--ink); display: grid; flex: 0 0 38px; font-size: 1rem; font-weight: 700; height: 38px; justify-content: center; }
  :global(.unload-action) { background: transparent; border: 1px solid var(--line-strong); border-radius: 8px; color: var(--muted); cursor: pointer; font: inherit; font-size: .78rem; min-height: 36px; padding: .4rem .7rem; }
  :global(.unload-action:hover) { border-color: var(--primary); color: var(--ink); }
  .empty-state { align-items: center; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); color: var(--muted); display: flex; flex-direction: column; margin-top: 1rem; min-height: 140px; justify-content: center; padding: 1.5rem; text-align: center; }
  .empty-state p { color: var(--ink); font-size: .94rem; font-weight: 650; margin: 0 0 .35rem; }
  .empty-state > span:last-child { font-size: .84rem; }
  .visually-hidden { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
  @keyframes pulse { to { opacity: .35; } }
  @media (max-width: 960px) {
    .intake-layout { grid-template-columns: 1fr; }
    .dropzone { min-height: 220px; padding: 1.5rem 1.25rem; }
  }
  @media (max-width: 680px) {
    .page-heading { align-items: start; flex-direction: column; }
    .activity-row { align-items: start; flex-wrap: wrap; }
    .activity-status { inline-size: 100%; padding-inline-start: calc(9px + .85rem); white-space: normal; }
    .section-heading { align-items: start; flex-wrap: wrap; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; transition-duration: .01ms !important; }
  }
</style>
