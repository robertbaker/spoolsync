<script lang="ts">
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { onDestroy, onMount } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";
  import { announceConnectionChange } from "./connection-events";
  import { announceChange } from "./load-state";
  import { normalizeServerUrl, type ServerConnectionService } from "./server-connections";

  let {
    service,
    onFetchStart,
    onLoaded,
    autoFetch = false,
  }: {
    service: ServerConnectionService;
    onFetchStart: () => number;
    onLoaded: (result: LoadResult, revision: number) => boolean;
    /** Fetch once on mount when a connection is saved (the Load screen's opt-in auto-fetch). */
    autoFetch?: boolean;
  } = $props();

  // The form starts from the saved connection; later edits are the user's until the next fetch.
  // svelte-ignore state_referenced_locally
  const initial = service.saved();
  let baseUrl = $state(initial?.baseUrl ?? "");
  let secret = $state(initial?.secret ?? "");
  let hasSaved = $state(initial !== null);
  let showSecret = $state(false);
  let fetching = $state(false);
  let status = $state("");
  let failed = $state(false);
  let operation = 0;

  const id = $derived(service.source);
  const canFetch = $derived(
    !fetching && baseUrl.trim() !== "" && (!service.secretRequired || secret.trim() !== ""),
  );

  onMount(() => {
    // Only a saved connection with every credential it needs; a tab-only secret may be gone.
    if (autoFetch && hasSaved) void fetchSpools();
  });

  // A fetch that finishes after this screen is gone must not save credentials the person may have
  // forgotten in the meantime.
  onDestroy(() => {
    operation += 1;
  });

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    void fetchSpools();
  }

  async function fetchSpools(): Promise<void> {
    if (!canFetch) return;
    const credentials = { baseUrl: normalizeServerUrl(baseUrl), secret: secret.trim() };
    const revision = onFetchStart();
    const attempt = ++operation;
    fetching = true;
    failed = false;
    status = tr("app.conn.fetchingFrom", { url: credentials.baseUrl });
    try {
      const result = await service.load(credentials);
      if (attempt !== operation) return;
      // Saving a new address drops the previous API snapshot and review choices, so it runs before
      // the result is stored. Announcing the change rejects in-flight requests, so it runs after.
      const changed = service.save(credentials);
      hasSaved = true;
      baseUrl = credentials.baseUrl;
      let stored: boolean;
      try {
        stored = onLoaded(result, revision);
      } finally {
        // Announce even when storing the result throws, so requests tied to the old address stop.
        if (changed) announceConnectionChange(service.source);
      }
      status = stored
        ? result.warnings.length
          ? tr("app.conn.server.loadedNotes", {
              count: result.spools.length,
              notes: result.warnings.length,
            })
          : tr("app.conn.server.loaded", { count: result.spools.length })
        : tr("app.conn.changedDuring");
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : tr("app.conn.server.fetchFailed");
    } finally {
      if (attempt === operation) fetching = false;
    }
  }

  function forget(): void {
    operation++;
    fetching = false;
    try {
      service.clear();
      // Storage failures are swallowed by clear(), so confirm the connection is really gone.
      if (service.saved() !== null) throw new Error("connection still stored");
      announceConnectionChange(service.source);
      announceChange();
      hasSaved = false;
      baseUrl = "";
      secret = "";
      failed = false;
      status = tr("app.conn.server.forgotten");
    } catch {
      failed = true;
      status = tr("app.conn.noRemove");
    }
  }
</script>

<section class="server-connection" aria-labelledby={`${id}-connection-title`}>
  <header>
    <h2 id={`${id}-connection-title`}>{service.title}</h2>
    <p>{service.description}</p>
  </header>

  <form onsubmit={submit}>
    <div class="field">
      <label for={`${id}-url`}>{service.urlLabel}</label>
      <input
        id={`${id}-url`}
        bind:value={baseUrl}
        type="text"
        inputmode="url"
        autocomplete="off"
        placeholder={service.urlPlaceholder}
        spellcheck="false"
        autocapitalize="none"
        disabled={fetching}
      />
    </div>
    <div class="field">
      <label for={`${id}-secret`}>
        {service.secretLabel}{#if !service.secretRequired}
          <small>{tr("app.conn.optional")}</small>
        {/if}
      </label>
      <div class="secret-field">
        <input
          id={`${id}-secret`}
          aria-describedby={`${id}-secret-hint`}
          bind:value={secret}
          type={showSecret ? "text" : "password"}
          autocomplete="off"
          spellcheck="false"
          autocapitalize="none"
          disabled={fetching}
        />
        <ToggleRoot
          class="secret-toggle"
          pressed={showSecret}
          aria-label={tr(showSecret ? "app.conn.hideSecret" : "app.conn.showSecret", {
            label: service.secretLabel,
          })}
          disabled={fetching}
          onPressedChange={(next) => {
            showSecret = next;
          }}
        >
          {showSecret ? tr("app.conn.hide") : tr("app.conn.show")}
        </ToggleRoot>
      </div>
      <small id={`${id}-secret-hint`}>{service.secretHint}</small>
    </div>
    <div class="actions">
      <ButtonRoot class="primary-button" type="submit" disabled={!canFetch}>
        {fetching ? tr("app.conn.fetching") : tr("app.conn.fetch")}
      </ButtonRoot>
      {#if hasSaved}
        <ButtonRoot class="secondary-button" disabled={fetching} onclick={forget}>
          {tr("app.conn.forget")}
        </ButtonRoot>
      {/if}
    </div>
  </form>
  <p class="status" class:error={failed} class:busy={fetching} role="status" aria-live="polite">
    {status}
  </p>
</section>

<style>
  .server-connection {
    color: var(--ink);
    display: grid;
    gap: 0.95rem;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  header p {
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.5;
    margin-block-start: 0.25rem;
  }
  form {
    display: grid;
    gap: 0.9rem;
  }
  .field {
    display: grid;
    font-size: 0.82rem;
    font-weight: 640;
    gap: 0.38rem;
  }
  .field small {
    color: var(--muted);
    font-size: 0.73rem;
    font-weight: 400;
    line-height: 1.45;
  }
  input {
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
      box-shadow 140ms var(--ease-out);
    width: 100%;
  }
  input:hover:not(:disabled) {
    border-color: var(--line-strong);
  }
  input:disabled {
    opacity: 0.62;
    cursor: not-allowed;
  }
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .secret-field {
    align-items: stretch;
    display: flex;
    gap: 0.45rem;
  }
  .secret-field input {
    flex: 1;
    min-width: 0;
  }
  .secret-field :global(.secret-toggle) {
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
  .secret-field :global(.secret-toggle:hover:not(:disabled)) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    color: var(--accent-text);
  }
  .secret-field :global(.secret-toggle[aria-pressed="true"]) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line));
    color: var(--accent-text);
  }
  .secret-field :global(.secret-toggle:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
  }
  .status {
    color: var(--muted);
    font-size: 0.8rem;
    min-height: 1.25rem;
    overflow-wrap: anywhere;
  }
  .status.error {
    color: var(--danger);
    font-weight: 560;
  }
  .status.busy::after {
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
    .status.busy::after {
      animation: none;
      inline-size: 100%;
      opacity: 0.5;
    }
  }
</style>
