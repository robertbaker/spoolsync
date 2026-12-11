<script lang="ts">
  import { onMount } from "svelte";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { announceConnectionChange } from "~/scripts/connections/events";
  import { announceChange } from "~/scripts/load/state";
  import { normalizeServerUrl, type ServerConnectionService } from "../lib/server-connections";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  let { service, onFetchStart, onLoaded, autoFetch = false }: {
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
    status = `Fetching spools from ${credentials.baseUrl}…`;
    try {
      const result = await service.load(credentials);
      if (attempt !== operation) return;
      // Saving a new address drops the previous API snapshot and review choices, so it runs before
      // the result is stored. Announcing the change rejects in-flight requests, so it runs after.
      const changed = service.save(credentials);
      hasSaved = true;
      baseUrl = credentials.baseUrl;
      const stored = onLoaded(result, revision);
      if (changed) announceConnectionChange(service.source);
      status = stored
        ? `Loaded ${result.spools.length} ${result.spools.length === 1 ? "spool" : "spools"}${result.warnings.length ? ` with ${result.warnings.length} import ${result.warnings.length === 1 ? "note" : "notes"}` : ""}.`
        : "The inventory changed during this fetch. Fetch again to replace it.";
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : "Could not fetch spools.";
    } finally {
      if (attempt === operation) fetching = false;
    }
  }

  function forget(): void {
    operation++;
    fetching = false;
    try {
      service.clear();
      announceConnectionChange(service.source);
      announceChange();
      hasSaved = false;
      baseUrl = "";
      secret = "";
      failed = false;
      status = "Connection forgotten. Its API inventory was unloaded.";
    } catch {
      failed = true;
      status = "The browser could not remove the saved connection. Check storage access and try again.";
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
      <label for={`${id}-secret`}>{service.secretLabel}{#if !service.secretRequired} <small>(optional)</small>{/if}</label>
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
          aria-label={showSecret ? `Hide ${service.secretLabel}` : `Show ${service.secretLabel}`}
          disabled={fetching}
          onPressedChange={(next) => { showSecret = next; }}
        >
          {showSecret ? "Hide" : "Show"}
        </ToggleRoot>
      </div>
      <small id={`${id}-secret-hint`}>{service.secretHint}</small>
    </div>
    <div class="actions">
      <ButtonRoot class="primary-button" type="submit" disabled={!canFetch}>
        {fetching ? "Fetching…" : "Fetch spools"}
      </ButtonRoot>
      {#if hasSaved}
        <ButtonRoot class="secondary-button" disabled={fetching} onclick={forget}>Forget connection</ButtonRoot>
      {/if}
    </div>
  </form>
  <p class="status" class:error={failed} role="status" aria-live="polite">{status}</p>
</section>

<style>
  .server-connection { color: var(--ink); display: grid; gap: .9rem; }
  h2, p { margin: 0; }
  h2 { font-size: 1.05rem; font-weight: 680; letter-spacing: -.02em; }
  header p { color: var(--muted); font-size: .82rem; line-height: 1.5; margin-block-start: .3rem; }
  form { display: grid; gap: .85rem; }
  .field { display: grid; font-size: .82rem; font-weight: 640; gap: .35rem; }
  .field small { color: var(--muted); font-size: .73rem; font-weight: 400; line-height: 1.45; }
  input { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .85rem; min-height: 43px; padding: .6rem .75rem; width: 100%; }
  input:disabled { opacity: .65; }
  input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .secret-field { align-items: stretch; display: flex; gap: .45rem; }
  .secret-field input { flex: 1; min-width: 0; }
  .secret-field :global(.secret-toggle) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 620; min-height: 43px; padding: 0 .8rem; }
  .actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  .status { color: var(--muted); font-size: .8rem; min-height: 1.25rem; overflow-wrap: anywhere; }
  .status.error { color: var(--danger); }
</style>
