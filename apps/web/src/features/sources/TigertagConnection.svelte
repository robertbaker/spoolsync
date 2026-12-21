<script lang="ts">
  import { tr } from "../../i18n";
  import { onDestroy, onMount } from "svelte";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import { clearTigertagSession, loadTigertagSession, saveRefreshedTigertagSession, saveTigertagSession } from "./tigertag-session-storage";
  import { announceConnectionChange } from "./connection-events";
  import { announceChange } from "./load-state";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";

  let { onFetchStart, onLoaded, autoFetch = false }: {
    onFetchStart: () => number;
    onLoaded: (result: LoadResult, revision: number) => boolean;
    /** Fetch once on mount when signed in (the Load screen's opt-in auto-fetch). */
    autoFetch?: boolean;
  } = $props();

  onMount(() => {
    if (autoFetch && signedInAs) void fetchInventory();
  });

  onDestroy(() => {
    operation += 1;
  });

  let signedInAs = $state(loadTigertagSession()?.email ?? null);
  let email = $state("");
  let password = $state("");
  let remember = $state(false);
  let showPassword = $state(false);
  let busy = $state(false);
  let status = $state("");
  let failed = $state(false);
  let operation = 0;

  async function signInToCloud(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      failed = true;
      status = tr("app.tt.enter");
      return;
    }
    const attempt = ++operation;
    busy = true;
    failed = false;
    status = tr("app.tt.signingIn");
    try {
      const { signIn } = await import("@spoolsync/core/adapters/tigertag/cloud");
      const session = await signIn(email.trim(), password);
      if (attempt !== operation) return;
      saveTigertagSession(session, remember);
      signedInAs = session.email;
      announceConnectionChange("tigertag");
      status = tr("app.tt.signedInStatus");
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : tr("app.tt.signInFailed");
    } finally {
      // The password is never kept, whatever the outcome.
      password = "";
      if (attempt === operation) busy = false;
    }
  }

  async function fetchInventory(): Promise<void> {
    const session = loadTigertagSession();
    if (busy || !session) return;
    const revision = onFetchStart();
    const attempt = ++operation;
    busy = true;
    failed = false;
    status = tr("app.tt.fetchingStatus");
    try {
      const { loadTigertagCloud, TigertagCloud } = await import("@spoolsync/core/adapters/tigertag/cloud");
      const result = await loadTigertagCloud(
        new TigertagCloud(session, (fresh) => saveRefreshedTigertagSession(fresh, session.remember, session)),
      );
      if (attempt !== operation) return;
      status = onLoaded(result, revision)
        ? tr("app.conn.loadedFrom", { count: result.spools.length, service: "TigerTag" })
        : tr("app.conn.changedDuring");
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : tr("app.tt.fetchFailed");
    } finally {
      if (attempt === operation) busy = false;
    }
  }

  function signOut(): void {
    operation++;
    busy = false;
    clearTigertagSession();
    // Storage failures are swallowed by the clear, so confirm the session is really gone.
    if (loadTigertagSession()) {
      failed = true;
      status = tr("app.conn.noRemove");
      return;
    }
    announceConnectionChange("tigertag");
    announceChange();
    signedInAs = null;
    failed = false;
    status = tr("app.tt.signedOut");
  }
</script>

<section class="tigertag-connection" aria-labelledby="tigertag-connection-title">
  <header>
    <h2 id="tigertag-connection-title">{tr("app.tt.title")}</h2>
    <p>{tr("app.tt.hint")}</p>
  </header>

  {#if signedInAs}
    <p class="signed-in">{tr("app.tt.signedIn")} <strong>{signedInAs}</strong></p>
    <div class="actions">
      <ButtonRoot class="primary-button" disabled={busy} onclick={() => void fetchInventory()}>
        {busy ? tr("app.conn.fetching") : tr("app.tt.fetch")}
      </ButtonRoot>
      <ButtonRoot class="secondary-button" onclick={signOut}>{tr("app.tt.signOut")}</ButtonRoot>
    </div>
  {:else}
    <form aria-label={tr("app.tt.form")} onsubmit={signInToCloud} novalidate>
      <div class="field">
        <label for="tigertag-email">{tr("app.tt.email")}</label>
        <input id="tigertag-email" bind:value={email} type="email" inputmode="email" enterkeyhint="next" autocomplete="username" autocapitalize="none" spellcheck="false" disabled={busy} required />
      </div>
      <div class="field">
        <label for="tigertag-password">{tr("app.tt.password")}</label>
        <div class="secret-field">
          <input id="tigertag-password" aria-describedby="tigertag-password-hint" bind:value={password} type={showPassword ? "text" : "password"} enterkeyhint="done" autocomplete="current-password" disabled={busy} required />
          <ToggleRoot
            class="secret-toggle"
            pressed={showPassword}
            aria-label={showPassword ? tr("app.tt.hidePassword") : tr("app.tt.showPassword")}
            disabled={busy}
            onPressedChange={(next) => { showPassword = next; }}
          >
            {showPassword ? tr("app.conn.hide") : tr("app.conn.show")}
          </ToggleRoot>
        </div>
        <small id="tigertag-password-hint">{tr("app.tt.google")}</small>
      </div>
      <label class="remember">
        <input bind:checked={remember} type="checkbox" disabled={busy} />
        <span>{tr("app.tt.stay")}</span>
      </label>
      <div class="actions">
        <ButtonRoot class="primary-button" type="submit" disabled={busy}>{busy ? tr("app.tt.signingIn") : tr("app.tt.signIn")}</ButtonRoot>
      </div>
    </form>
  {/if}
  <p class="status" class:error={failed} class:busy={busy} role="status" aria-live="polite">{status}</p>
</section>

<style>
  .tigertag-connection { color: var(--ink); display: grid; gap: .9rem; }
  h2, p { margin: 0; }
  h2 { font-size: 1.05rem; font-weight: 680; letter-spacing: -.02em; }
  header p, .signed-in { color: var(--muted); font-size: .82rem; line-height: 1.5; margin-block-start: .3rem; }
  .signed-in strong { color: var(--ink); overflow-wrap: anywhere; }
  form { display: grid; gap: .85rem; }
  .field, .remember { font-size: .82rem; font-weight: 640; }
  .field { display: grid; gap: .35rem; }
  .field small { color: var(--muted); font-size: .73rem; font-weight: 400; line-height: 1.45; }
  input:not([type="checkbox"]) { background: var(--canvas); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); font: inherit; font-size: .85rem; min-height: 43px; padding: .6rem .75rem; width: 100%; }
  input:disabled { opacity: .65; }
  input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .remember { align-items: center; display: flex; font-weight: 600; gap: .55rem; }
  .remember input { accent-color: var(--primary); height: 1rem; width: 1rem; }
  .secret-field { align-items: stretch; display: flex; gap: .45rem; }
  .secret-field input { flex: 1; min-width: 0; }
  .secret-field :global(.secret-toggle) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 620; min-height: 43px; padding: 0 .8rem; }
  .actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  .status { color: var(--muted); font-size: .8rem; min-height: 1.25rem; overflow-wrap: anywhere; }
  .status.error { color: var(--danger); }
  .status.busy::after { animation: slide 1.2s ease-in-out infinite; background: linear-gradient(90deg, transparent, var(--primary), transparent); block-size: 2px; border-radius: 1px; content: ""; display: block; inline-size: 40%; margin-block-start: .35rem; }
  @keyframes slide { from { translate: -100% 0; } to { translate: 250% 0; } }
  @media (prefers-reduced-motion: reduce) { .status.busy::after { animation: none; inline-size: 100%; opacity: .5; } }
  @media (pointer: coarse) { .remember { min-block-size: 44px; } }
</style>
