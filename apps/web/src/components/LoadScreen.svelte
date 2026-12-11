<script lang="ts">
  import { onMount } from "svelte";
  import {
    SOURCE_IDS,
    SOURCE_LABELS,
    type LoadResult,
    type SourceId,
  } from "@spoolsync/core/core/model";
  import {
    detectInventorySources,
    loadInventoryFile,
    type DetectedInventory,
  } from "@spoolsync/core/workflow";
  import {
    clearLoadResult,
    readLoadResult,
    saveLoadResult,
  } from "~/lib/browser/storage";
  import { SERVICE_VIEWS } from "~/lib/services";
  import { changedConnectionSource, CONNECTION_CHANGED } from "~/scripts/connections/events";
  import { isLocalApp, legacyLoadUrl } from "../lib/legacy-links";
  import SpoolmanConnection from "./SpoolmanConnection.svelte";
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
  };

  let inventories = $state<LoadResult[]>([]);
  let imports = $state<ImportTask[]>([]);
  let isDragging = $state(false);
  let isProcessing = $state(false);
  let fileInput = $state<HTMLInputElement>();
  let nextTaskId = 1;
  const apiServices = SERVICE_VIEWS.filter((service) => service.apiInBrowser);
  const fileServices = SERVICE_VIEWS.filter((service) => service.formats.length > 0);
  const toolsLink = legacyLoadUrl();
  const localApp = isLocalApp();
  const loads = new LoadState({ clearLoadResult, readLoadResult, saveLoadResult });
  let mounted = false;
  // Keep binary input out of Svelte's reactive graph while an ambiguous format awaits a choice.
  const pendingInput = new Map<number, Uint8Array>();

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
    function invalidateConnection(event: Event): void {
      const source = changedConnectionSource(event);
      if (!source || source === "spoolman") loads.invalidateApi("spoolman");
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
    if (task.status === "queued") return "Waiting to check";
    if (task.status === "reading") return "Checking export";
    if (task.status === "choice") return "Choose the source";
    if (task.status === "error") return "Could not load";
    return `Loaded ${task.spoolCount ?? 0} ${task.spoolCount === 1 ? "spool" : "spools"}`;
  }

  async function loadAs(task: ImportTask, source: SourceId, started = loads.foreignRevision(source)): Promise<void> {
    const input = pendingInput.get(task.id);
    if (!input) {
      updateTask(task.id, { status: "error", message: "The file could not be read again. Choose it once more." });
      return;
    }

    updateTask(task.id, { status: "reading", source, message: undefined });
    const ticket = loads.startFileRead(source);
    try {
      const result = await loadInventoryFile(source, input);
      if (!mounted) return;
      if (!result.spools.length && result.warnings.length) {
        throw new Error(result.warnings.join(" "));
      }

      if (started !== loads.foreignRevision(source) || !loads.claimFileStore(source, ticket)) {
        throw new Error(`${SOURCE_LABELS[source]} changed while this file was being read. Add the file again to replace it.`);
      }
      storeInventory(result);
      updateTask(task.id, {
        status: "loaded",
        source,
        spoolCount: result.spools.length,
        warningCount: result.warnings.length,
        message: result.warnings.length
          ? `${result.warnings.length} import ${result.warnings.length === 1 ? "note" : "notes"}; review them before syncing.`
          : undefined,
      });
    } catch (error) {
      if (!mounted) return;
      updateTask(task.id, {
        status: "error",
        source,
        message: error instanceof Error ? error.message : "This export could not be read.",
      });
    } finally {
      pendingInput.delete(task.id);
    }
  }

  function storeInventory(result: LoadResult): void {
    const saved = saveLoadResult(result);
    announceChange();
    if (!saved) {
      throw new Error("The browser could not save this inventory for Review. Free some browser storage and try again.");
    }
  }

  function loadSpoolmanResult(result: LoadResult, revision: number): boolean {
    if (!mounted || !loads.isCurrent(result.source, revision, "api")) return false;
    storeInventory(result);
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
            message: "Exports must be 20 MB or smaller. Check that you chose an inventory export.",
          });
          continue;
        }

        updateTask(task.id, { status: "reading" });
        const revisions = new Map(SOURCE_IDS.map((source) => [source, loads.foreignRevision(source)]));
        try {
          const input = new Uint8Array(await task.file.arrayBuffer());
          const candidates = await detectInventorySources(task.file.name, input);
          if (!mounted) return;
          if (candidates.length === 0) {
            updateTask(task.id, {
              status: "error",
              message: "No supported inventory format was detected. Check the file and try again.",
            });
            continue;
          }

          pendingInput.set(task.id, input);
          if (candidates.length > 1) {
            updateTask(task.id, {
              status: "choice",
              candidates,
              message: "This export could belong to more than one service. Choose the service it came from.",
            });
            break;
          }

          const { source } = candidates[0]!;
          await loadAs(task, source, revisions.get(source));
        } catch (error) {
          updateTask(task.id, {
            status: "error",
            message: error instanceof Error ? error.message : "This export could not be read.",
          });
        }
      }
    } finally {
      isProcessing = false;
      if (mounted && imports.some((task) => task.status === "queued")) {
        queueMicrotask(() => void processQueue());
      }
    }
  }

  function addFiles(fileList: FileList | readonly File[] | null | undefined): void {
    if (!fileList?.length) return;
    const incoming = [...fileList];
    const active = imports.filter((task) => task.status === "queued" || task.status === "reading" || task.status === "choice").length;
    const room = Math.max(0, MAX_FILES_PER_BATCH - active);
    const accepted = incoming.slice(0, room);
    const rejected = incoming.slice(room);

    const tasks: ImportTask[] = accepted.map((file) => ({
      id: nextTaskId++,
      file,
      status: file.size > MAX_FILE_BYTES ? "error" : "queued",
      message: file.size > MAX_FILE_BYTES
        ? "Exports must be 20 MB or smaller. Check that you chose an inventory export."
        : undefined,
    }));
    for (const file of rejected) {
      tasks.push({
        id: nextTaskId++,
        file,
        status: "error",
        message: `Only ${MAX_FILES_PER_BATCH} files can be processed at once. Add these after the current files finish.`,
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

  function clearImportHistory(): void {
    imports = imports.filter((task) => task.status === "queued" || task.status === "reading" || task.status === "choice");
  }
</script>

<section class="load-screen" aria-labelledby="load-title">
  <header class="page-heading">
    <div>
      <h1 id="load-title">Load inventories</h1>
      <p>Bring exports together here. Your files stay in this browser tab.</p>
    </div>
    <div class="button-row">
      <a class="button secondary" href="#/inventory">Back to inventory</a>
      {#if inventories.length >= 2}
        <a class="button" href="#/review">Review differences</a>
      {/if}
    </div>
  </header>

  <div class="intake-layout">
    <section class="intake-card file-choice" aria-labelledby="file-choice-title">
      <header class="choice-heading">
        <div>
          <h2 id="file-choice-title">Import an export file</h2>
          <p>Works with every supported service. Files are read in this tab.</p>
        </div>
      </header>
      <div
        class="dropzone"
        class:dragging={isDragging}
        role="region"
        ondragover={(event) => { event.preventDefault(); isDragging = true; }}
        ondragleave={() => isDragging = false}
        ondrop={onDrop}
        aria-label="Inventory file drop area"
      >
        <div class="drop-icon" aria-hidden="true">↑</div>
        <h3>Drop inventory exports here</h3>
        <p>Up to {MAX_FILES_PER_BATCH} files at a time · 20 MB max per file</p>
        <button class="secondary-action" type="button" onclick={() => fileInput?.click()}>Choose files</button>
        <input
          bind:this={fileInput}
          class="visually-hidden"
          type="file"
          multiple
          accept=".json,.csv,.xlsx,.ttag,.zip"
          onchange={onFileChange}
          aria-label="Choose inventory export files"
        />
      </div>
    </section>

    {#if localApp}
      <section class="intake-card spoolman-choice" aria-label="Direct Spoolman connection">
        <SpoolmanConnection onFetchStart={() => loads.nextRevision("spoolman")} onLoaded={loadSpoolmanResult} />
        <p class="other-sources-note">For other supported services, import an export file above.</p>
      </section>
    {:else}
      <aside class="connection-overview" aria-labelledby="connections-title">
        <div>
          <h2 id="connections-title">Connected services</h2>
          <p>Connect to a local server or cloud account when an export file is not the right fit.</p>
        </div>
        <ul class="api-service-list">
          {#each apiServices as service (service.id)}
            <li><span class="connection-mark" aria-hidden="true">↗</span><span>{service.name}</span><span>{service.kind}</span></li>
          {/each}
        </ul>
        <a class="text-action" href={`${toolsLink}#tour-load`}>Connect a service <span aria-hidden="true">→</span></a>
      </aside>
    {/if}
  </div>

  <details class="supported-services">
    <summary>Supported export formats</summary>
    <ul>
      {#each fileServices as service (service.id)}
        <li><strong>{service.name}</strong><span>{service.formats.join(", ").toUpperCase()}</span></li>
      {/each}
    </ul>
  </details>

  {#if imports.length}
    <section class="import-queue" aria-labelledby="queue-title">
      <div class="section-heading">
        <div>
          <h2 id="queue-title">Import activity</h2>
          <p role="status" aria-live="polite">{pendingCount ? `${pendingCount} file${pendingCount === 1 ? "" : "s"} to finish` : "Your selected files have been checked"}</p>
        </div>
        {#if pendingCount === 0}
          <button class="text-action" type="button" onclick={clearImportHistory}>Clear activity</button>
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
              {#if task.status === "choice" && task.candidates}
                <fieldset class="source-choice">
                  <legend>Which service exported this file?</legend>
                  {#each task.candidates as candidate (candidate.source)}
                    <button
                      type="button"
                      class="choice-button"
                      onclick={() => void chooseSource(task, candidate.source)}
                      disabled={isProcessing}
                    >
                      <span>{SOURCE_LABELS[candidate.source]}</span>
                      <span class="candidate-count">{candidate.spoolCount} {candidate.spoolCount === 1 ? "spool" : "spools"}</span>
                    </button>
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
        <h2 id="loaded-title">Loaded inventories</h2>
        <p>{inventories.length} {inventories.length === 1 ? "service" : "services"} · {totalSpools} {totalSpools === 1 ? "spool" : "spools"}</p>
      </div>
      {#if inventories.length >= 2}
        <a class="text-action" href="#/review">Continue to review <span aria-hidden="true">→</span></a>
      {/if}
    </div>

    {#if inventories.length === 0}
      <div class="empty-state">
        <span class="empty-line" aria-hidden="true"></span>
        <p>No inventories loaded yet</p>
        <span>Start with an export file above. SpoolSync will identify its service when possible.</span>
      </div>
    {:else}
      <ul class="inventory-list">
        {#each inventories as inventory (inventory.source)}
          <li class="inventory-row">
            <div class="service-mark" aria-hidden="true">{SOURCE_LABELS[inventory.source].slice(0, 1)}</div>
            <div class="inventory-name">
              <strong>{SOURCE_LABELS[inventory.source]}</strong>
              <span>{inventory.spools.length} {inventory.spools.length === 1 ? "spool" : "spools"}{inventory.warnings.length ? ` · ${inventory.warnings.length} import ${inventory.warnings.length === 1 ? "note" : "notes"}` : ""}</span>
            </div>
            <button class="unload-action" type="button" onclick={() => unload(inventory.source)} aria-label={`Unload ${SOURCE_LABELS[inventory.source]} inventory`}>Unload</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</section>

<style>
  .load-screen { --soft: var(--canvas); color: var(--ink); }
  .page-heading, .section-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
  .page-heading { align-items: center; flex-wrap:wrap; margin-block-end: 2rem; }
  h1, h2, p { margin: 0; }
  h1 { font-size: clamp(1.8rem, 3.2vw, 2.65rem); font-weight: 680; letter-spacing: -.045em; line-height: 1.08; }
  .page-heading p, .section-heading p { color: var(--muted); font-size: .94rem; margin-block-start: .55rem; }
  h2 { font-size: 1.08rem; font-weight: 640; letter-spacing: -.02em; }
  .intake-layout { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
  .intake-card { align-content: start; background: var(--paper); border: 1px solid var(--line); border-radius: 16px; min-width: 0; padding: clamp(1rem, 2vw, 1.4rem); }
  .choice-heading { align-items: start; display: flex; gap: .8rem; margin-block-end: 1rem; min-height: 48px; }
  .choice-heading p { color: var(--muted); font-size: .82rem; line-height: 1.45; margin-block-start: .3rem; }
  .spoolman-choice :global(> *) { margin: 0; }
  .other-sources-note { color: var(--muted); font-size: .8rem; line-height: 1.45; margin-block-start: .75rem !important; }
  .dropzone { align-items: center; background: var(--soft); border: 1.5px dashed var(--line-strong); border-radius: 18px; display: flex; flex-direction: column; justify-content: center; min-height: 270px; padding: 2rem; text-align: center; transition: background .18s ease, border-color .18s ease, transform .18s ease; }
  .dropzone:has(.secondary-action:hover), .dropzone:has(.secondary-action:focus-visible) { border-color: var(--accent); background: #f6f9fe; }
  .dropzone.dragging { background: var(--accent-soft); border-color: var(--accent); transform: scale(1.01); }
  .drop-icon { align-items: center; border: 1px solid var(--line-strong); border-radius: 14px; corner-shape: squircle; color: var(--accent); display: grid; font-size: 1.8rem; font-weight: 500; height: 48px; margin-block-end: 1rem; width: 48px; }
  .dropzone h3 { font-size: 1.25rem; margin: 0; }
  .dropzone p { color: var(--muted); font-size: .9rem; margin-block: .45rem 1.15rem; }
  .secondary-action { align-items: center; border-radius: 10px; cursor: pointer; display: inline-flex; font: inherit; font-size: .9rem; font-weight: 620; gap: .55rem; justify-content: center; min-height: 44px; padding: .65rem 1rem; text-decoration: none; }
  .secondary-action { background: var(--ink); border: 1px solid var(--ink); color: white; }
  .secondary-action:hover { background: #393733; }
  .secondary-action:focus-visible, .text-action:focus-visible, .unload-action:focus-visible, .choice-button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
  .connection-overview { align-content: start; background: #fff; border: 1px solid var(--line); border-radius: 14px; display: grid; gap: .7rem; padding: 1rem 1.1rem; }
  .connection-overview h2 { font-size: .98rem; }
  .connection-overview > div p { color: var(--muted); font-size: .79rem; line-height: 1.5; margin-block-start: .4rem; }
  .api-service-list { list-style:none; margin:0; padding:0; }
  .api-service-list li { align-items:center; border-block-start:1px solid var(--line); display:grid; gap:.45rem; grid-template-columns:20px minmax(0,1fr) auto; min-height:36px; font-size:.78rem; font-weight:600; }
  .api-service-list li span:last-child { color:var(--muted); font-size:.69rem; font-weight:500; text-align:end; }
  .connection-mark { color:var(--accent); }
  .supported-services { border-block-start:1px solid var(--line); margin-block-start:1.6rem; padding-block-start:1rem; }
  .supported-services summary { border-radius:6px; color:var(--muted); cursor:pointer; display:inline-flex; align-items:center; min-height:36px; padding-inline:4px; font-size:.84rem; font-weight:620; }
  .supported-services summary:hover { color:var(--ink); }
  .supported-services summary:focus-visible { outline:3px solid var(--accent); outline-offset:3px; }
  .supported-services::details-content { block-size:0; opacity:0; overflow:clip; transition:block-size .22s ease, opacity .18s ease, content-visibility .22s allow-discrete; }
  .supported-services[open]::details-content { block-size:auto; opacity:1; }
  .supported-services ul { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); list-style:none; margin:0; padding:0; }
  .supported-services li { align-items:center; border-block-end:1px solid var(--line); display:flex; justify-content:space-between; gap:1rem; min-height:42px; padding-inline:.3rem; }
  .supported-services li strong { font-size:.76rem; font-weight:600; }
  .supported-services li span { color:var(--muted); font-size:.66rem; letter-spacing:.05em; }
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
  .choice-button { align-items: center; background: white; border: 1px solid var(--line); border-radius: 9px; color: var(--ink); cursor: pointer; display: inline-flex; font: inherit; font-size: .82rem; gap: .65rem; min-height: 40px; padding: .45rem .7rem; }
  .choice-button:hover { border-color: var(--accent); }
  .candidate-count { color: var(--muted); font-size: .74rem; }
  .text-action { background: none; border: 0; color: var(--accent); cursor: pointer; font: inherit; font-size: .85rem; font-weight: 620; padding: .4rem 0; text-decoration: none; }
  .service-mark { align-items: center; background: #f3f1ed; border-radius: 9px; color: #4d4a45; display: grid; flex: 0 0 38px; font-size: 1rem; font-weight: 700; height: 38px; justify-content: center; }
  .unload-action { background: transparent; border: 1px solid var(--line); border-radius: 8px; color: #625e58; cursor: pointer; font: inherit; font-size: .78rem; min-height: 36px; padding: .4rem .7rem; }
  .unload-action:hover { border-color: #c5bfb7; color: var(--ink); }
  .empty-state { align-items: center; color: var(--muted); display: flex; flex-direction: column; min-height: 165px; justify-content: center; text-align: center; }
  .empty-state p { color: var(--ink); font-size: .94rem; font-weight: 620; margin-block: .8rem .3rem; }
  .empty-state > span:last-child { font-size: .82rem; }
  .empty-line { background: #e6e2dc; height: 1px; width: 32px; }
  .visually-hidden { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
  @keyframes pulse { to { opacity: .35; } }
  @media (max-width: 680px) {
    .page-heading { align-items: start; flex-direction: column; }
    .intake-layout { grid-template-columns: 1fr; }
    .dropzone { min-height: 235px; padding: 1.5rem 1rem; }
    .activity-row { align-items: start; }
    .activity-status { display: none; }
    .section-heading { align-items: start; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; transition-duration: .01ms !important; }
  }
</style>
