<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trNumber } from "../../i18n";
  import type { FileHistory } from "./file-history-storage";
  import { focusHeading } from "./focus-heading";
  import { formatFileSize, formatLoadedDate } from "./load-sources";

  /**
   * Which file was used last time for each service that is not loaded now. Browsers will not reopen
   * a file for a page, so this is a reminder of what to choose; the file's contents are never
   * kept.
   */
  let {
    history,
    loaded,
    onForget,
  }: {
    history: FileHistory;
    loaded: ReadonlySet<SourceId>;
    onForget: (source: SourceId) => void;
  } = $props();

  const entries = $derived(
    SOURCE_IDS.flatMap((source) => {
      const entry = history[source];
      return entry && !loaded.has(source) ? [{ source, ...entry }] : [];
    }),
  );
</script>

{#if entries.length}
  <section class="file-history" aria-labelledby="file-history-title">
    <h3 id="file-history-title">{tr("app.load.history.title")}</h3>
    <p class="hint">{tr("app.load.history.hint")}</p>
    <ul>
      {#each entries as entry (entry.source)}
        <li>
          <span class="entry">
            <span class="service">{SOURCE_LABELS[entry.source]}</span>
            <strong>{entry.name}</strong>
            <span class="meta">
              {trNumber(entry.spools)} {tr("app.ins.spoolsNoun", { count: entry.spools })},
              {formatFileSize(entry.size)}, {formatLoadedDate(entry.loadedAt)}
            </span>
          </span>
          <ButtonRoot
            class="forget"
            aria-label={tr("app.load.history.forgetLabel", {
              service: SOURCE_LABELS[entry.source],
            })}
            onclick={() => {
              onForget(entry.source);
              void focusHeading("file-history-title");
            }}
          >
            {tr("app.load.history.forget")}
          </ButtonRoot>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .file-history {
    border-block-start: 1px solid var(--line);
    display: grid;
    gap: 0.4rem;
    margin-block-start: 1rem;
    padding-block-start: 0.95rem;
  }
  h3 {
    font-size: 0.84rem;
    font-weight: 680;
    margin: 0;
    letter-spacing: -0.01em;
  }
  .hint {
    color: var(--muted);
    font-size: 0.76rem;
    margin: 0;
  }
  ul {
    display: grid;
    gap: 0.35rem;
    list-style: none;
    margin: 0.2rem 0 0;
    padding: 0;
  }
  li {
    align-items: center;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    display: flex;
    gap: 0.6rem;
    justify-content: space-between;
    min-block-size: 40px;
    padding: 0.35rem 0.7rem;
    transition: border-color 140ms var(--ease-out);
  }
  li:hover {
    border-color: var(--line-strong);
  }
  .entry {
    display: flex;
    flex-wrap: wrap;
    font-size: 0.8rem;
    gap: 0.15rem 0.55rem;
    min-inline-size: 0;
    align-items: baseline;
  }
  .service {
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 680;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  strong {
    font-weight: 650;
    overflow-wrap: anywhere;
  }
  .meta {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    font-size: 0.76rem;
  }
  :global(.forget) {
    background: none;
    border: 0;
    border-radius: var(--radius-sm);
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 640;
    min-block-size: 32px;
    padding: 0.25rem 0.45rem;
    text-decoration: underline;
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  :global(.forget:hover) {
    text-decoration-thickness: 2px;
    background: var(--accent-soft);
  }
  :global(.forget:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
</style>
