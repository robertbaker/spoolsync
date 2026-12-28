<script lang="ts">
  import {
    browserEnvironment,
    diagnoseConnection,
    loadSpoolman,
    normalizeBaseUrl,
    type Diagnosis,
    type SpoolmanConnection,
  } from "@spoolsync/core/adapters/spoolman";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { onDestroy, onMount } from "svelte";

  import { AlertDialog } from "../../components/starwind-primitives/alert-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";
  import { announceConnectionChange } from "./connection-events";
  import { announceChange } from "./load-state";
  import LoadSpoolmanSetupHelp from "./LoadSpoolmanSetupHelp.svelte";
  import {
    clearSpoolmanConnection,
    loadSpoolmanConnection,
    saveSpoolmanConnection,
    type StoredSpoolmanConnection,
  } from "./spoolman-connection-storage";

  let {
    onFetchStart,
    onLoaded,
    autoFetch = false,
  }: {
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
  let failed = $state(false);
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
    status = tr("app.sm.restored");
  }

  function displayDiagnosis(result: Diagnosis): void {
    diagnosis = result;
    if (result.code === "ok") return;
    status = savedConnection ? tr("app.sm.notSavedPrevious") : tr("app.sm.notSavedNothing");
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
        title: tr("app.sm.checkAddress"),
        detail: error instanceof Error ? error.message : tr("app.sm.validAddress"),
      };
      status = savedConnection ? tr("app.sm.notSavedPrevious") : tr("app.sm.nothingSaved");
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
    status = tr("app.sm.testingFrom", { url: normalizedUrl, origin: window.location.origin });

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
        status = tr("app.sm.notStored");
        return;
      }

      savedConnection = saved;
      baseUrl = saved.baseUrl;
      token = saved.token ?? "";
      rememberToken = saved.rememberToken;
      announceConnectionChange("spoolman");
      status = tr("app.sm.verified");
    } catch (error) {
      if (attempt !== operation) return;
      diagnosis = {
        code: "unreachable",
        title: tr("app.sm.testFailed"),
        detail: error instanceof Error ? error.message : tr("app.sm.couldNotTest"),
      };
      status = savedConnection ? tr("app.sm.notSavedPrevious") : tr("app.sm.nothingSaved");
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
    failed = false;
    status = tr("app.conn.fetchingFrom", { url: savedConnection.baseUrl });

    try {
      const result = await loadSpoolman(savedConnection, { signal: controller.signal });
      if (controller.signal.aborted || attempt !== operation) return;
      status = onLoaded(result, revision)
        ? tr("app.conn.loadedFrom", { count: result.spools.length, service: "Spoolman" })
        : tr("app.conn.changedDuring");
    } catch (error) {
      if (attempt !== operation) return;
      if (controller.signal.aborted) {
        status = tr("app.sm.cancelled");
      } else {
        failed = true;
        status = error instanceof Error ? error.message : tr("app.sm.fetchFailed");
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
      status = tr("app.sm.forgotten");
    } catch {
      status = tr("app.conn.noRemove");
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

  onDestroy(() => {
    operation += 1;
    fetchController?.abort();
  });
</script>

<section class="spoolman-panel" aria-labelledby="spoolman-title">
  <header class="panel-heading">
    <div>
      <h2 id="spoolman-title">{tr("app.sm.title")}</h2>
      <p>{tr("app.sm.hint")}</p>
    </div>
  </header>

  {#if savedConnection}
    <p class="saved-status">
      <span class="status-dot" aria-hidden="true"></span>{tr("app.sm.saved")}
      <strong>{savedConnection.baseUrl}</strong>
    </p>
  {/if}

  <form class="connection-form" onsubmit={testAndSave}>
    <label>
      <span>{tr("app.sm.address")}</span>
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
      <small>{tr("app.sm.addressHint")}</small>
    </label>

    <label>
      <span>{tr("app.sm.token")} <small class="optional">{tr("app.conn.optional")}</small></span>
      <div class="token-field">
        <input
          bind:value={token}
          type={showToken ? "text" : "password"}
          autocomplete="off"
          placeholder={tr("app.sm.tokenPlaceholder")}
          spellcheck="false"
          disabled={testing || fetching}
        />
        <ToggleRoot
          class="token-toggle"
          pressed={showToken}
          aria-label={showToken ? tr("app.sm.hideToken") : tr("app.sm.showToken")}
          disabled={testing || fetching}
          onPressedChange={(next) => {
            showToken = next;
          }}
        >
          {showToken ? tr("app.conn.hide") : tr("app.conn.show")}
        </ToggleRoot>
      </div>
      <small>{tr("app.sm.tokenHint")}</small>
    </label>

    <label class="remember-option">
      <input bind:checked={rememberToken} type="checkbox" disabled={testing || fetching} />
      <span>
        <strong>{tr("app.sm.remember")}</strong><small>{tr("app.sm.rememberHint")}</small>
      </span>
    </label>

    <div class="form-actions">
      <ButtonRoot
        class="primary-button"
        type="submit"
        disabled={testing || fetching || !baseUrl.trim()}
      >
        {testing ? tr("app.sm.testing") : tr("app.sm.test")}
      </ButtonRoot>
      {#if savedConnection && isDirty}
        <ButtonRoot class="secondary-button" disabled={testing || fetching} onclick={restoreSaved}>
          {tr("app.sm.restore")}
        </ButtonRoot>
      {/if}
    </div>
  </form>

  {#if diagnosis}
    <section
      class="diagnosis"
      class:success={diagnosis.code === "ok"}
      class:error={diagnosis.code !== "ok"}
      aria-labelledby="diagnosis-title"
      role={diagnosis.code === "ok" ? "status" : "alert"}
    >
      <h3 id="diagnosis-title">{diagnosis.title}</h3>
      <p>{diagnosis.detail}</p>
      {#if diagnosis.envLine}
        <div class="cors-help">
          {#if diagnosis.code === "cors"}
            <p>{tr("app.sm.corsBlocked")}</p>
          {:else}
            <p>{tr("app.sm.corsMaybe")}</p>
          {/if}
          <pre><code>{diagnosis.envLine}</code></pre>
          <p>{tr("app.sm.corsPort")}</p>
        </div>
      {/if}
      {#if diagnosis.code === "ok" && diagnosis.info}
        <p class="version-line">
          {tr("app.sm.version", {
            version: diagnosis.info.version,
            count: diagnosis.spoolCount ?? 0,
          })}
        </p>
      {/if}
    </section>
  {/if}

  <LoadSpoolmanSetupHelp envLine={diagnosis?.envLine} expanded={diagnosis?.code === "cors"} />

  {#if savedConnection}
    <section class="fetch-section" aria-labelledby="fetch-title">
      <div>
        <h3 id="fetch-title">{tr("app.sm.load")}</h3>
        <p>{tr("app.sm.loadHint")}</p>
      </div>
      <div class="fetch-actions">
        <ButtonRoot class="primary-button" disabled={!canFetch} onclick={() => void fetchSpools()}>
          {fetching ? tr("app.conn.fetching") : tr("app.conn.fetch")}
        </ButtonRoot>
        {#if fetching}
          <ButtonRoot class="secondary-button" onclick={() => fetchController?.abort()}>
            {tr("app.sm.cancelFetch")}
          </ButtonRoot>
        {/if}
      </div>
      {#if isDirty}<p class="dirty-note">{tr("app.sm.dirty")}</p>{/if}
    </section>

    <section class="forget-section" aria-labelledby="forget-title">
      <div>
        <h3 id="forget-title">{tr("app.sm.remove")}</h3>
        <p>{tr("app.sm.removeHint")}</p>
      </div>
      <AlertDialog.Root bind:open={confirmingForget}>
        <AlertDialog.Trigger class="danger-button">{tr("app.conn.forget")}</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>{tr("app.sm.confirmTitle")}</AlertDialog.Title>
              <AlertDialog.Description>
                {tr("app.sm.confirmText")}
              </AlertDialog.Description>
              <div class="alert-dialog-actions">
                <AlertDialog.Close class="secondary-button">{tr("app.sm.keep")}</AlertDialog.Close>
                <AlertDialog.Close class="danger-button" onclick={confirmForget}>
                  {tr("app.conn.forget")}
                </AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  {/if}

  <p
    class="status-message"
    class:error={failed}
    class:busy={fetching || testing}
    role="status"
    aria-live="polite"
  >
    {status}
  </p>
</section>

<style>
  .spoolman-panel {
    color: var(--ink);
    display: grid;
    gap: 1rem;
  }
  .panel-heading {
    align-items: start;
    display: flex;
    gap: 0.8rem;
    min-height: 44px;
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.12rem;
    font-weight: 700;
    letter-spacing: -0.025em;
  }
  h3 {
    font-size: 0.92rem;
    font-weight: 680;
    letter-spacing: -0.01em;
  }
  .panel-heading p,
  .fetch-section p,
  .forget-section p {
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.5;
    margin-block-start: 0.25rem;
  }
  .saved-status {
    align-items: center;
    background: color-mix(in oklab, var(--success) 8%, var(--paper));
    border: 1px solid color-mix(in oklab, var(--success) 26%, var(--line));
    border-radius: 999px;
    color: var(--muted);
    display: inline-flex;
    flex-wrap: wrap;
    font-size: 0.8rem;
    gap: 0.45rem;
    justify-self: start;
    padding: 0.3rem 0.75rem;
  }
  .saved-status strong {
    color: var(--ink);
    overflow-wrap: anywhere;
    font-weight: 660;
  }
  .status-dot {
    background: var(--green);
    border-radius: 50%;
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--green) 22%, transparent);
    flex: none;
    height: 0.5rem;
    width: 0.5rem;
  }
  .connection-form {
    display: grid;
    gap: 0.95rem;
  }
  .connection-form > label:not(.remember-option) {
    display: grid;
    gap: 0.38rem;
    font-size: 0.82rem;
    font-weight: 640;
  }
  input[type="text"],
  input[type="password"] {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    min-height: 42px;
    padding: 0.55rem 0.78rem;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
    width: 100%;
  }
  input[type="text"]:hover:not(:disabled),
  input[type="password"]:hover:not(:disabled) {
    border-color: var(--line-strong);
  }
  .token-field {
    display: flex;
    gap: 0.45rem;
    align-items: stretch;
  }
  .token-field input {
    flex: 1;
    min-width: 0;
  }
  .token-field :global(.token-toggle) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 640;
    min-height: 42px;
    padding: 0 0.85rem;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
    white-space: nowrap;
  }
  .token-field :global(.token-toggle:hover:not(:disabled)) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    color: var(--accent-text);
  }
  .token-field :global(.token-toggle[aria-pressed="true"]) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line));
    color: var(--accent-text);
  }
  input:disabled {
    opacity: 0.62;
    cursor: not-allowed;
  }
  .connection-form small {
    color: var(--muted);
    font-size: 0.73rem;
    font-weight: 400;
    line-height: 1.45;
  }
  .optional {
    display: inline;
  }
  .remember-option {
    align-items: start;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    cursor: pointer;
    display: flex;
    gap: 0.65rem;
    padding: 0.65rem 0.8rem;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .remember-option:hover {
    border-color: var(--line-strong);
  }
  .remember-option:has(input:checked) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 35%, var(--line));
  }
  .remember-option > input {
    accent-color: var(--primary);
    height: 1rem;
    margin-block-start: 0.15rem;
    width: 1rem;
    flex: none;
  }
  .remember-option span {
    display: grid;
    gap: 0.18rem;
  }
  .remember-option strong {
    font-size: 0.8rem;
    font-weight: 660;
  }
  .form-actions,
  .fetch-actions {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
  }
  :global(.primary-button),
  :global(.secondary-button),
  :global(.danger-button) {
    align-items: center;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 660;
    justify-content: center;
    letter-spacing: -0.005em;
    min-height: 40px;
    padding: 0.52rem 1rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 160ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  @media (prefers-reduced-motion: no-preference) {
    :global(.primary-button:not(:disabled):active),
    :global(.secondary-button:not(:disabled):active),
    :global(.danger-button:not(:disabled):active) {
      scale: 0.975;
    }
  }
  :global(.primary-button) {
    background: var(--primary);
    border-color: color-mix(in oklab, var(--primary) 85%, black);
    color: var(--primary-foreground);
  }
  :global(.primary-button:hover:not(:disabled)) {
    background: var(--primary-hover);
    box-shadow: 0 4px 12px -2px color-mix(in oklab, var(--primary) 32%, transparent);
  }
  :global(.secondary-button) {
    background: var(--paper);
    border-color: var(--line-strong);
    color: var(--ink);
  }
  :global(.secondary-button:hover:not(:disabled)) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    box-shadow: var(--shadow-sm);
  }
  :global(.danger-button) {
    background: var(--paper);
    border-color: color-mix(in oklab, var(--danger) 38%, var(--line));
    color: var(--danger);
  }
  :global(.danger-button:hover:not(:disabled)) {
    background: color-mix(in oklab, var(--danger) 10%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 60%, var(--line));
  }
  :global(button:disabled) {
    cursor: not-allowed;
    opacity: 0.6;
    box-shadow: none;
  }
  :global(.primary-button:disabled) {
    background: var(--secondary);
    border-color: var(--line);
    color: var(--muted);
    opacity: 1;
  }
  :global(button:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .diagnosis {
    border: 1px solid var(--line);
    border-inline-start-width: 3px;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    padding: 0.9rem 1rem;
  }
  .diagnosis p {
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 0.3rem;
  }
  .diagnosis.success {
    background: color-mix(in oklab, var(--green) 8%, var(--paper));
    border-color: color-mix(in oklab, var(--green) 32%, var(--line));
    border-inline-start-color: var(--green);
    color: var(--green);
  }
  .diagnosis.error {
    background: color-mix(in oklab, var(--danger) 7%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 32%, var(--line));
    border-inline-start-color: var(--danger);
    color: var(--danger);
  }
  .cors-help {
    border-block-start: 1px solid color-mix(in oklab, currentColor 24%, transparent);
    margin-block-start: 0.8rem;
    padding-block-start: 0.65rem;
  }
  pre {
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    margin: 0.55rem 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    padding: 0.65rem 0.75rem;
  }
  code {
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }
  .version-line {
    font-weight: 660;
    font-variant-numeric: tabular-nums;
  }
  .fetch-section,
  .forget-section {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    display: flex;
    flex-wrap: wrap;
    gap: 0.85rem 1rem;
    align-items: center;
    justify-content: space-between;
    padding: 0.85rem 1rem;
  }
  .forget-section {
    background: color-mix(in oklab, var(--danger) 3%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 18%, var(--line));
  }
  .fetch-section > div:first-child,
  .forget-section > div:first-child {
    flex: 1;
    min-width: 220px;
  }
  .dirty-note {
    color: var(--warning) !important;
    flex-basis: 100%;
    font-weight: 560;
  }
  .status-message {
    color: var(--muted);
    font-size: 0.8rem;
    min-height: 1.25rem;
    overflow-wrap: anywhere;
  }
  .status-message.error {
    color: var(--danger);
    font-weight: 560;
  }
  .status-message.busy::after {
    animation: slide 1.2s ease-in-out infinite;
    background: linear-gradient(90deg, transparent, var(--primary), transparent);
    block-size: 2px;
    border-radius: 1px;
    content: "";
    display: block;
    inline-size: 40%;
    margin-block-start: 0.35rem;
  }
  @keyframes slide {
    from {
      translate: -100% 0;
    }
    to {
      translate: 250% 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .status-message.busy::after {
      animation: none;
      inline-size: 100%;
      opacity: 0.5;
    }
  }
  @media (pointer: coarse) {
    .remember-option {
      min-block-size: 44px;
    }
  }

  @media (max-width: 600px) {
    .fetch-section,
    .forget-section {
      align-items: stretch;
      flex-direction: column;
    }
    .fetch-actions :global(> button),
    .forget-section :global(> button) {
      flex: 1;
    }
  }
</style>
