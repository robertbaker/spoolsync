<script lang="ts">
  import {
    CHANGELOG_PAGE_URL,
    countItems,
    filterReleases,
    presentKinds,
    type SectionKind,
    shortHash,
  } from "@spoolsync/web-shared/features/changelog/changelog";
  import { onDestroy } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr, trDate } from "../../i18n";
  import {
    APP_VERSION,
    changelogView,
    describeChangelogFailure,
    fetchChangelogText,
    markChangelogRead,
    readChangelogCache,
    type ChangelogView,
  } from "./changelog";

  /** The newest releases start expanded. */
  const OPEN_BY_DEFAULT = 2;

  let open = $state(false);
  let loading = $state(false);
  let view = $state.raw<ChangelogView | null>(null);
  let seen = $state<string | null>(null);
  let notice = $state("");
  let failed = $state(false);
  let query = $state("");
  /** Rejects a response that arrives after a newer request or after the panel closed. */
  let revision = 0;

  let kinds = $state<SectionKind[]>([]);
  let releaseOverrides = $state<Record<string, boolean>>({});
  const available = $derived(view ? presentKinds(view.releases) : []);
  const shown = $derived(view ? filterReleases(view.releases, { query, kinds }) : []);
  const filtering = $derived(query.trim() !== "" || kinds.length > 0);

  function toggleKind(kind: SectionKind, on: boolean): void {
    kinds = on ? [...kinds, kind] : kinds.filter((value) => value !== kind);
  }

  async function load(): Promise<void> {
    const id = ++revision;
    const cached = readChangelogCache();
    if (cached) view = changelogView(cached.text, APP_VERSION, seen);
    loading = true;
    notice = "";
    failed = false;
    try {
      const text = await fetchChangelogText();
      if (id !== revision) return;
      view = changelogView(text, APP_VERSION, seen);
    } catch (error) {
      if (id !== revision) return;
      const reason = describeChangelogFailure(error);
      failed = !cached;
      notice = cached
        ? tr("app.log.cached", { reason, date: trDate(cached.fetchedAt) })
        : tr("app.log.failed", { reason });
    } finally {
      if (id === revision) loading = false;
    }
  }

  // The version sits in <strong>, so the sentence is split around it.
  const hintParts = $derived(tr("app.log.hint", { version: "\u0000" }).split("\u0000"));

  function show(): void {
    open = true;
    seen = markChangelogRead(APP_VERSION);
    void load();
  }

  function hide(): void {
    revision++;
    open = false;
    loading = false;
  }

  onDestroy(() => {
    revision++;
  });
</script>

<section class="settings-section" aria-labelledby="changelog-title">
  <div class="section-intro">
    <h2 id="changelog-title">{tr("app.log.title")}</h2>
    <p>{hintParts[0]}<strong>v{APP_VERSION}</strong>{hintParts[1]}</p>
  </div>
  <div class="changelog-actions">
    {#if open}
      <ButtonRoot
        class="secondary-button"
        onclick={hide}
        aria-expanded="true"
        aria-controls="changelog-body"
      >
        {tr("app.log.hide")}
      </ButtonRoot>
      <ButtonRoot class="secondary-button" disabled={loading} onclick={() => void load()}>
        {tr("app.log.again")}
      </ButtonRoot>
    {:else}
      <ButtonRoot
        class="secondary-button"
        onclick={show}
        aria-expanded="false"
        aria-controls="changelog-body"
      >
        {tr("app.log.show")}
      </ButtonRoot>
    {/if}
  </div>

  <div id="changelog-body" hidden={!open}>
    {#if open}
      <p class="changelog-note">
        <a
          class="changelog-link"
          href={CHANGELOG_PAGE_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {tr("app.log.full")}<span class="visually-hidden">{tr("app.log.newTab")}</span>
        </a>
      </p>
      <p class="changelog-status" class:error={failed} role="status">
        {#if loading && !view}{tr("app.log.loading")}{:else}{notice}{/if}
      </p>
      {#if view}
        {#if view.note}<p class="changelog-note">{view.note}</p>{/if}
        {#if view.newVersions.size}
          <p class="changelog-note">
            {tr("app.log.newSince", { count: view.newVersions.size, version: seen ?? "" })}
          </p>
        {/if}
        <label class="field-label" for="changelog-search">{tr("app.log.search")}</label>
        <input
          id="changelog-search"
          class="changelog-search"
          type="search"
          enterkeyhint="search"
          autocomplete="off"
          spellcheck="false"
          bind:value={query}
          onkeydown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              query = "";
            }
          }}
        />
        {#if available.length > 1}
          <div class="kind-chips" role="group" aria-label={tr("app.log.kinds")}>
            {#each available as kind (kind)}
              <ToggleRoot
                class="chip"
                pressed={kinds.includes(kind)}
                onPressedChange={(on) => toggleKind(kind, on)}
              >
                {tr(`app.log.kind.${kind}`)}
              </ToggleRoot>
            {/each}
          </div>
        {/if}
        {#if shown.length}
          <ol class="release-list" aria-label={tr("app.log.releases")}>
            {#each shown as release, index (release.version)}
              <li>
                <Collapsible.Root
                  open={filtering || (releaseOverrides[release.version] ?? index < OPEN_BY_DEFAULT)}
                  onOpenChange={(next) => {
                    releaseOverrides = { ...releaseOverrides, [release.version]: next };
                  }}
                >
                  <Collapsible.Trigger class="release-trigger">
                    <span class="release-version">v{release.version}</span>
                    {#if release.date}<time datetime={release.date}>{release.date}</time>{/if}
                    {#if release.version === APP_VERSION}
                      <span class="pill current">{tr("app.log.here")}</span>
                    {/if}
                    {#if view.newVersions.has(release.version)}
                      <span class="pill new">{tr("app.log.new")}</span>
                    {/if}
                    <span class="release-count">
                      {tr("app.log.changes", { count: countItems(release) })}
                    </span>
                  </Collapsible.Trigger>
                  <Collapsible.Panel>
                    {#if release.url}
                      <p class="changelog-note">
                        <a
                          class="changelog-link"
                          href={release.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {tr("app.log.compare")}<span class="visually-hidden">
                            {tr("app.log.newTab")}
                          </span>
                        </a>
                      </p>
                    {/if}
                    {#each release.sections as section (section.title)}
                      <h3>{section.title}</h3>
                      <ul class="release-items">
                        {#each section.items as item, itemIndex (itemIndex)}
                          <li>
                            {#if item.scope}<strong>{item.scope}:</strong>{/if}
                            {item.text}
                            {#each item.commits as commit (commit.hash)}
                              {#if commit.url}
                                <a
                                  class="commit"
                                  href={commit.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {shortHash(commit.hash)}
                                </a>
                              {:else}
                                <code class="commit">{shortHash(commit.hash)}</code>
                              {/if}
                            {/each}
                          </li>
                        {/each}
                      </ul>
                    {/each}
                  </Collapsible.Panel>
                </Collapsible.Root>
              </li>
            {/each}
          </ol>
          {#if view.truncated && !filtering}
            <p class="changelog-note">{tr("app.log.older")}</p>
          {/if}
        {:else}
          <p class="changelog-note">{tr("app.log.noMatch", { query })}</p>
        {/if}
      {/if}
    {/if}
  </div>
</section>

<style>
  .kind-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .kind-chips :global(.chip) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--ink);
    font: inherit;
    font-size: 0.8rem;
    min-height: 34px;
    padding: 0.3rem 0.85rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .kind-chips :global(.chip:hover) {
    border-color: var(--line-strong);
    background: var(--surface-subtle);
  }
  .kind-chips :global(.chip[aria-pressed="true"]) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
    font-weight: 650;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 680;
    letter-spacing: -0.02em;
  }
  h3 {
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    margin: 0.85rem 0 0.3rem;
    text-transform: uppercase;
  }
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.55;
    margin-block-start: 0.35rem;
  }
  .section-intro strong {
    color: var(--ink);
  }
  .changelog-actions {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem 1rem;
    margin-block-start: 1rem;
  }
  .changelog-link {
    color: var(--accent-text);
    font-size: 0.84rem;
    font-weight: 600;
  }
  .changelog-status {
    color: var(--muted);
    font-size: 0.8rem;
    margin-block-start: 0.75rem;
    min-height: 1.2em;
  }
  .changelog-status.error {
    color: var(--danger);
  }
  .changelog-note {
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.5;
    margin-block-start: 0.5rem;
  }
  .field-label {
    display: block;
    font-size: 0.84rem;
    font-weight: 650;
    margin-block: 1rem 0.35rem;
  }
  .changelog-search {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    corner-shape: squircle;
    inline-size: min(100%, 24rem);
    min-height: 40px;
    padding-inline: 0.75rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .changelog-search:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .release-list {
    list-style: none;
    margin: 1rem 0 0;
    padding: 0;
  }
  .release-list > li {
    border-block-start: 1px solid var(--line);
  }
  :global(.release-trigger) {
    align-items: center;
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
    display: flex;
    flex-wrap: wrap;
    font: inherit;
    gap: 0.35rem 0.65rem;
    min-height: 44px;
    padding-block: 0.5rem;
    text-align: start;
    width: 100%;
  }
  :global(.release-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    border-radius: 6px;
  }
  .release-version {
    font-weight: 700;
  }
  time,
  .release-count {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .release-count {
    margin-inline-start: auto;
  }
  .pill {
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
  }
  .pill.current {
    background: var(--accent-soft);
    color: var(--accent-text);
  }
  .pill.new {
    background: color-mix(in oklab, var(--success) 16%, var(--paper));
    color: var(--success);
  }
  .release-items {
    font-size: 0.84rem;
    line-height: 1.5;
    margin: 0 0 0.75rem;
    padding-inline-start: 1.2rem;
  }
  .release-items li + li {
    margin-block-start: 0.25rem;
  }
  .commit {
    color: var(--muted);
    font-family: ui-monospace, monospace;
    font-size: 0.74rem;
    margin-inline-start: 0.35rem;
  }
</style>
