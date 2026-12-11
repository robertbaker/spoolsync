<script lang="ts">
  import { onDestroy, onMount } from "svelte";

  import {
    browserEnvironment,
    diagnoseConnection,
    loadSpoolman,
    normalizeBaseUrl,
    type Diagnosis,
    type SpoolmanConnection,
  } from "@spoolsync/core/adapters/spoolman";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import {
    clearSpoolmanConnection,
    loadSpoolmanConnection,
    saveSpoolmanConnection,
    type StoredSpoolmanConnection,
  } from "~/lib/browser/storage";
  import { announceConnectionChange } from "~/scripts/connections/events";
  import { announceChange } from "~/scripts/load/state";
  import { AlertDialog } from "./starwind-primitives/alert-dialog";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";
  import LoadSpoolmanSetupHelp from "./LoadSpoolmanSetupHelp.svelte";

  let { onFetchStart, onLoaded, autoFetch = false }: {
    onFetchStart: () => number;
    onLoaded: (result: LoadResult, revision: number) => boolean;
    /** Fetch once on mount when a connection is saved (the Load screen's opt-in auto-fetch). */
    autoFetch?: boolean;
  } = $props();

  let baseUrl = $state("");
  let token = $state("");
  let showToken = $state(false);
  let rememberToken = $state(false);
  let savedConnection = $state<StoredSpoolmanConnection | null>(null);
  let diagnosis = $state<Diagnosis | null>(null);
  let status = $state("");
  let testing = $state(false);
  let fetching = $state(false);
  let confirmingForget = $state(false);
  let operation = 0;
  let fetchController: AbortController | null = null;

  const isDirty = $derived(
    savedConnection !== null &&
      (baseUrl !== savedConnection.baseUrl ||
        token !== (savedConnection.token ?? "") ||
        rememberToken !== savedConnection.rememberToken),
  );
  const canFetch = $derived(savedConnection !== null && !isDirty && !testing && !fetching);

  function restoreSaved(): void {
    if (!savedConnection) return;
    baseUrl = savedConnection.baseUrl;
    token = savedConnection.token ?? "";
    rememberToken = savedConnection.rememberToken;
    diagnosis = null;
    status = "Restored the saved connection details. No request was sent.";
  }

  function displayDiagnosis(result: Diagnosis): void {
    diagnosis = result;
    if (result.code === "ok") return;
    const previous = savedConnection ? " The previous saved connection remains in use." : " Nothing was saved.";
    status = `Not saved.${previous}`;
  }

  async function testAndSave(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (testing || fetching) return;

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeBaseUrl(baseUrl).toString().replace(/\/$/, "");
    } catch (error) {
      diagnosis = {
        code: "invalid-url",
        title: "Check the server address",
        detail: error instanceof Error ? error.message : "Enter a valid Spoolman address.",
      };
      status = savedConnection ? "Not saved. The previous saved connection remains in use." : "Nothing was saved.";
      return;
    }

    const connection: StoredSpoolmanConnection & SpoolmanConnection = {
      baseUrl: normalizedUrl,
      token: token.trim() || undefined,
      rememberToken,
    };
    const attempt = ++operation;
    testing = true;
    diagnosis = null;
    status = `Testing ${normalizedUrl} from ${window.location.origin}…`;

    try {
      const result = await diagnoseConnection(connection, await browserEnvironment());
      if (attempt !== operation) return;
      displayDiagnosis(result);
      if (result.code !== "ok") return;

      saveSpoolmanConnection(connection);
      const saved = loadSpoolmanConnection();
      if (
        !saved ||
        saved.baseUrl !== connection.baseUrl ||
        saved.rememberToken !== connection.rememberToken ||
        (saved.token ?? "") !== (connection.token ?? "")
      ) {
        status = "The connection works, but browser storage did not save it. Check this browser’s storage settings and try again.";
        return;
      }

      savedConnection = saved;
      baseUrl = saved.baseUrl;
      token = saved.token ?? "";
      rememberToken = saved.rememberToken;
      announceConnectionChange("spoolman");
      status = "Connection verified and saved. Fetch spools when you’re ready.";
    } catch (error) {
      if (attempt !== operation) return;
      diagnosis = {
        code: "unreachable",
        title: "Connection test failed",
        detail: error instanceof Error ? error.message : "Could not test this Spoolman address.",
      };
      status = savedConnection ? "Not saved. The previous saved connection remains in use." : "Nothing was saved.";
    } finally {
      if (attempt === operation) testing = false;
    }
  }

  async function fetchSpools(): Promise<void> {
    if (!canFetch || !savedConnection) return;
    const revision = onFetchStart();
    const controller = new AbortController();
    fetchController = controller;
    const attempt = ++operation;
    fetching = true;
    diagnosis = null;
    status = `Fetching spools from ${savedConnection.baseUrl}…`;

    try {
      const result = await loadSpoolman(savedConnection, { signal: controller.signal });
      if (controller.signal.aborted || attempt !== operation) return;
      status = onLoaded(result, revision)
        ? `Loaded ${result.spools.length} ${result.spools.length === 1 ? "spool" : "spools"} from Spoolman.`
        : "The inventory changed during this fetch. Fetch again to replace it.";
    } catch (error) {
      if (attempt !== operation) return;
      if (controller.signal.aborted) {
        status = "Fetch cancelled. No inventory was loaded.";
      } else {
        status = error instanceof Error ? error.message : "Could not fetch spools from Spoolman.";
      }
    } finally {
      if (fetchController === controller) fetchController = null;
      if (attempt === operation) fetching = false;
    }
  }

  function confirmForget(): void {
    if (!savedConnection) return;
    operation++;
    fetchController?.abort();
    fetchController = null;
    testing = false;
    fetching = false;
    try {
      // Touch both stores first so a blocked storage getter is reported instead of claiming success.
      void window.localStorage.length;
      void window.sessionStorage.length;
      clearSpoolmanConnection();
      announceConnectionChange("spoolman");
      announceChange();
      savedConnection = null;
      baseUrl = "";
      token = "";
      rememberToken = false;
      diagnosis = null;
      confirmingForget = false;
      status = "Spoolman connection forgotten. Its API inventory and saved review choices were cleared.";
    } catch {
      status = "The browser could not remove the saved connection. Check storage access and try again.";
    }
  }

  onMount(() => {
    const saved = loadSpoolmanConnection();
    if (saved) {
      savedConnection = saved;
      baseUrl = saved.baseUrl;
      token = saved.token ?? "";
      rememberToken = saved.rememberToken;
      if (autoFetch) void fetchSpools();
    }
  });

  onDestroy(() => fetchController?.abort());
</script>

<section class="spoolman-panel" aria-labelledby="spoolman-title">
  <header class="panel-heading">
    <div>
      <h2 id="spoolman-title">Connect to Spoolman</h2>
      <p>Fetch spools directly from your local server. Requests stay between this app and Spoolman.</p>
    </div>
  </header>

  {#if savedConnection}
    <p class="saved-status"><span class="status-dot" aria-hidden="true"></span>Saved server: <strong>{savedConnection.baseUrl}</strong></p>
  {/if}

  <form class="connection-form" onsubmit={testAndSave}>
    <label>
      <span>Spoolman server address</span>
      <input
        bind:value={baseUrl}
        type="text"
        inputmode="url"
        autocomplete="url"
        placeholder="http://spoolman.local:7912"
        spellcheck="false"
        autocapitalize="none"
        disabled={testing || fetching}
      />
      <small>Use the address you open in your browser. A bare host is okay; the API path is added automatically.</small>
    </label>

    <label>
      <span>API token <small class="optional">(optional)</small></span>
      <div class="token-field">
        <input
          bind:value={token}
          type={showToken ? "text" : "password"}
          autocomplete="off"
          placeholder="Optional · Spoolman-NG only"
          spellcheck="false"
          disabled={testing || fetching}
        />
        <ToggleRoot
          class="token-toggle"
          pressed={showToken}
          aria-label={showToken ? "Hide API token" : "Show API token"}
          disabled={testing || fetching}
          onPressedChange={(next) => { showToken = next; }}
        >
          {showToken ? "Hide" : "Show"}
        </ToggleRoot>
      </div>
      <small>The token is sent directly to Spoolman and is never included in diagnostic messages.</small>
    </label>

    <label class="remember-option">
      <input bind:checked={rememberToken} type="checkbox" disabled={testing || fetching} />
      <span><strong>Remember token in this browser</strong><small>Off keeps the token in this tab’s session storage. The server address is still remembered.</small></span>
    </label>

    <div class="form-actions">
      <ButtonRoot class="primary-button" type="submit" disabled={testing || fetching || !baseUrl.trim()}>
        {testing ? "Testing and saving…" : "Test and save connection"}
      </ButtonRoot>
      {#if savedConnection && isDirty}
        <ButtonRoot class="secondary-button" disabled={testing || fetching} onclick={restoreSaved}>Restore saved details</ButtonRoot>
      {/if}
    </div>
  </form>

  {#if diagnosis}
    <section class="diagnosis" class:success={diagnosis.code === "ok"} class:error={diagnosis.code !== "ok"} aria-labelledby="diagnosis-title" role={diagnosis.code === "ok" ? "status" : "alert"}>
      <h3 id="diagnosis-title">{diagnosis.title}</h3>
      <p>{diagnosis.detail}</p>
      {#if diagnosis.envLine}
        <div class="cors-help">
          {#if diagnosis.code === "cors"}
            <p>Spoolman is reachable, but its CORS settings do not allow this app’s exact browser origin. Add this setting to Spoolman’s environment and restart its server:</p>
          {:else}
            <p>If Spoolman is running, its CORS settings may also need to allow this app’s exact browser origin. Add this setting to Spoolman’s environment and restart its server:</p>
          {/if}
          <pre><code>{diagnosis.envLine}</code></pre>
          <p>The origin includes the local app’s port. If you launch the app at a different address or port, test again and use the new value.</p>
        </div>
      {/if}
      {#if diagnosis.code === "ok" && diagnosis.info}
        <p class="version-line">Spoolman {diagnosis.info.version} · {diagnosis.spoolCount ?? 0} spools found</p>
      {/if}
    </section>
  {/if}

  <LoadSpoolmanSetupHelp envLine={diagnosis?.envLine} expanded={diagnosis?.code === "cors"} />

  {#if savedConnection}
    <section class="fetch-section" aria-labelledby="fetch-title">
      <div>
        <h3 id="fetch-title">Load inventory</h3>
        <p>This reads spools directly from the saved server. Nothing is changed on Spoolman.</p>
      </div>
      <div class="fetch-actions">
        <ButtonRoot class="primary-button" disabled={!canFetch} onclick={() => void fetchSpools()}>
          {fetching ? "Fetching…" : "Fetch spools"}
        </ButtonRoot>
        {#if fetching}
          <ButtonRoot class="secondary-button" onclick={() => fetchController?.abort()}>Cancel fetch</ButtonRoot>
        {/if}
      </div>
      {#if isDirty}<p class="dirty-note">Test and save these edited details before fetching.</p>{/if}
    </section>

    <section class="forget-section" aria-labelledby="forget-title">
      <div>
        <h3 id="forget-title">Remove saved connection</h3>
        <p>Forget the address and token saved for this app.</p>
      </div>
      <AlertDialog.Root bind:open={confirmingForget}>
        <AlertDialog.Trigger class="danger-button">Forget connection</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>Forget this Spoolman connection?</AlertDialog.Title>
              <AlertDialog.Description>
                This removes the saved address and token, unloads its API inventory, and clears saved match answers and review choices.
              </AlertDialog.Description>
              <div class="alert-dialog-actions">
                <AlertDialog.Close class="secondary-button">Keep connection</AlertDialog.Close>
                <AlertDialog.Close class="danger-button" onclick={confirmForget}>Forget connection</AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  {/if}

  <p class="status-message" role="status" aria-live="polite">{status}</p>
</section>

<style>
  .spoolman-panel { color: var(--ink); display: grid; gap: 1rem; }
  .panel-heading { align-items: start; display: flex; gap: .8rem; min-height: 48px; }
  h2, h3, p { margin: 0; }
  h2 { font-size: 1.12rem; font-weight: 680; letter-spacing: -.025em; }
  h3 { font-size: .94rem; font-weight: 680; }
  .panel-heading p, .fetch-section p, .forget-section p { color: var(--muted); font-size: .82rem; line-height: 1.5; margin-block-start: .35rem; }
  .saved-status { align-items: center; color: var(--muted); display: flex; flex-wrap: wrap; font-size: .8rem; gap: .4rem; }
  .saved-status strong { color: var(--ink); overflow-wrap: anywhere; }
  .status-dot { background: var(--green); border-radius: 50%; height: .55rem; width: .55rem; }
  .connection-form { display: grid; gap: .9rem; }
  .connection-form > label:not(.remember-option) { display: grid; gap: .35rem; font-size: .82rem; font-weight: 640; }
  input[type="text"], input[type="password"] { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .85rem; min-height: 43px; padding: .6rem .75rem; width: 100%; }
  .token-field { display: flex; gap: .45rem; align-items: stretch; }
  .token-field input { flex: 1; min-width: 0; }
  .token-field :global(.token-toggle) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 620; min-height: 43px; padding: 0 .8rem; white-space: nowrap; }
  .token-field :global(.token-toggle:hover:not(:disabled)) { background: var(--accent-soft); border-color: var(--primary); }
  input:disabled { opacity: .65; }
  .connection-form small { color: var(--muted); font-size: .73rem; font-weight: 400; line-height: 1.45; }
  .optional { display: inline; }
  .remember-option { align-items: start; display: flex; gap: .65rem; }
  .remember-option > input { accent-color: var(--orange); height: 1rem; margin-block-start: .15rem; width: 1rem; }
  .remember-option span { display: grid; gap: .18rem; }
  .remember-option strong { font-size: .8rem; font-weight: 650; }
  .form-actions, .fetch-actions { align-items: center; display: flex; flex-wrap: wrap; gap: .55rem; }
  :global(.primary-button), :global(.secondary-button), :global(.danger-button) { align-items: center; border: 1px solid transparent; border-radius: 10px; corner-shape: squircle; cursor: pointer; display: inline-flex; font: inherit; font-size: .82rem; font-weight: 660; justify-content: center; min-height: 42px; padding: .58rem .95rem; }
  :global(.primary-button) { background: var(--primary); color: var(--primary-foreground); }
  :global(.primary-button:hover:not(:disabled)) { background: var(--primary-hover); }
  :global(.secondary-button) { background: var(--paper); border-color: var(--line-strong); color: var(--ink); }
  :global(.secondary-button:hover:not(:disabled)) { background: var(--accent-soft); border-color: var(--primary); }
  :global(.danger-button) { background: var(--paper); border-color: color-mix(in oklab, var(--danger) 40%, var(--line)); color: var(--danger); }
  :global(.danger-button:hover) { background: color-mix(in oklab, var(--danger) 10%, var(--paper)); }
  :global(button:disabled) { cursor: not-allowed; opacity: .65; }
  :global(.primary-button:disabled) { background: var(--secondary); border-color: var(--line); color: var(--muted); opacity: 1; }
  :global(button:focus-visible), input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .diagnosis { border: 1px solid; border-radius: 10px; padding: .9rem 1rem; }
  .diagnosis p { font-size: .8rem; line-height: 1.5; margin-block-start: .3rem; }
  .diagnosis.success { background: color-mix(in oklab, var(--green) 10%, var(--paper)); border-color: color-mix(in oklab, var(--green) 35%, var(--line)); color: var(--green); }
  .diagnosis.error { background: color-mix(in oklab, var(--danger) 8%, var(--paper)); border-color: color-mix(in oklab, var(--danger) 35%, var(--line)); color: var(--danger); }
  .cors-help { border-block-start: 1px solid currentColor; margin-block-start: .8rem; padding-block-start: .65rem; }
  pre { background: var(--canvas); border: 1px solid var(--line); border-radius: 6px; margin: .55rem 0; overflow-x: auto; padding: .65rem .75rem; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .78rem; overflow-wrap: anywhere; }
  .version-line { font-weight: 650; }
  .fetch-section, .forget-section { border-block-start: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 1rem; justify-content: space-between; padding-block-start: 1rem; }
  .fetch-section > div:first-child, .forget-section > div:first-child { flex: 1; min-width: 220px; }
  .dirty-note { color: var(--warning) !important; flex-basis: 100%; }
  .status-message { color: var(--muted); font-size: .8rem; min-height: 1.25rem; }
  @media (max-width: 600px) {
    .fetch-section, .forget-section { align-items: stretch; flex-direction: column; }
    .fetch-actions :global(> button), .forget-section :global(> button) { flex: 1; }
  }
</style>
