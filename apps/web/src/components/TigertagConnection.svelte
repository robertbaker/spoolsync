<script lang="ts">
  import { onMount } from "svelte";
  import type { LoadResult } from "@spoolsync/core/core/model";
  import {
    clearTigertagSession,
    loadTigertagSession,
    saveRefreshedTigertagSession,
    saveTigertagSession,
  } from "~/lib/browser/storage";
  import { announceConnectionChange } from "~/scripts/connections/events";
  import { announceChange } from "~/scripts/load/state";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  let { onFetchStart, onLoaded, autoFetch = false }: {
    onFetchStart: () => number;
    onLoaded: (result: LoadResult, revision: number) => boolean;
    /** Fetch once on mount when signed in (the Load screen's opt-in auto-fetch). */
    autoFetch?: boolean;
  } = $props();

  onMount(() => {
    if (autoFetch && signedInAs) void fetchInventory();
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
      status = "Enter your TigerTag email and password.";
      return;
    }
    const attempt = ++operation;
    busy = true;
    failed = false;
    status = "Signing in…";
    try {
      const { signIn } = await import("@spoolsync/core/adapters/tigertag/cloud");
      const session = await signIn(email.trim(), password);
      if (attempt !== operation) return;
      saveTigertagSession(session, remember);
      signedInAs = session.email;
      announceConnectionChange("tigertag");
      status = "Signed in to TigerTag. Fetch your inventory when you’re ready.";
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : "Could not sign in to TigerTag.";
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
    status = "Fetching from TigerTag…";
    try {
      const { loadTigertagCloud, TigertagCloud } = await import("@spoolsync/core/adapters/tigertag/cloud");
      const result = await loadTigertagCloud(
        new TigertagCloud(session, (fresh) => saveRefreshedTigertagSession(fresh, session.remember, session)),
      );
      if (attempt !== operation) return;
      status = onLoaded(result, revision)
        ? `Loaded ${result.spools.length} ${result.spools.length === 1 ? "spool" : "spools"} from TigerTag.`
        : "The inventory changed during this fetch. Fetch again to replace it.";
    } catch (error) {
      if (attempt !== operation) return;
      failed = true;
      status = error instanceof Error ? error.message : "Could not fetch from TigerTag.";
    } finally {
      if (attempt === operation) busy = false;
    }
  }

  function signOut(): void {
    operation++;
    busy = false;
    clearTigertagSession();
    announceConnectionChange("tigertag");
    announceChange();
    signedInAs = null;
    failed = false;
    status = "Signed out. The TigerTag session was removed from this browser.";
  }
</script>

<section class="tigertag-connection" aria-labelledby="tigertag-connection-title">
  <header>
    <h2 id="tigertag-connection-title">Connect to TigerTag cloud</h2>
    <p>Sign in to read your TigerTag inventory. Your password is sent only to TigerTag and never stored.</p>
  </header>

  {#if signedInAs}
    <p class="signed-in">Signed in as <strong>{signedInAs}</strong></p>
    <div class="actions">
      <ButtonRoot class="primary-button" disabled={busy} onclick={() => void fetchInventory()}>
        {busy ? "Fetching…" : "Fetch from TigerTag cloud"}
      </ButtonRoot>
      <ButtonRoot class="secondary-button" onclick={signOut}>Sign out</ButtonRoot>
    </div>
  {:else}
    <form aria-label="TigerTag account sign-in" onsubmit={signInToCloud} novalidate>
      <div class="field">
        <label for="tigertag-email">Email</label>
        <input id="tigertag-email" bind:value={email} type="email" autocomplete="username" autocapitalize="none" spellcheck="false" disabled={busy} required />
      </div>
      <div class="field">
        <label for="tigertag-password">Password</label>
        <div class="secret-field">
          <input id="tigertag-password" aria-describedby="tigertag-password-hint" bind:value={password} type={showPassword ? "text" : "password"} autocomplete="current-password" disabled={busy} required />
          <ToggleRoot
            class="secret-toggle"
            pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            disabled={busy}
            onPressedChange={(next) => { showPassword = next; }}
          >
            {showPassword ? "Hide" : "Show"}
          </ToggleRoot>
        </div>
        <small id="tigertag-password-hint">Accounts that sign in with Google need a password set in the TigerTag app first.</small>
      </div>
      <label class="remember">
        <input bind:checked={remember} type="checkbox" disabled={busy} />
        <span>Stay signed in on this device</span>
      </label>
      <div class="actions">
        <ButtonRoot class="primary-button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</ButtonRoot>
      </div>
    </form>
  {/if}
  <p class="status" class:error={failed} role="status" aria-live="polite">{status}</p>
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
  .remember input { accent-color: var(--orange); height: 1rem; width: 1rem; }
  .secret-field { align-items: stretch; display: flex; gap: .45rem; }
  .secret-field input { flex: 1; min-width: 0; }
  .secret-field :global(.secret-toggle) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 620; min-height: 43px; padding: 0 .8rem; }
  .actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  .status { color: var(--muted); font-size: .8rem; min-height: 1.25rem; overflow-wrap: anywhere; }
  .status.error { color: var(--danger); }
</style>
