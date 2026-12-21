<script lang="ts">
  import { tr, trNumber } from "../../i18n";
  import { SOURCE_IDS, SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";
  import type { FileHistory } from "./file-history-storage";
  import { formatFileSize, formatLoadedDate } from "./load-sources";
  import { focusHeading } from "./focus-heading";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

  /**
   * Which file was used last time for each service that is not loaded now. Browsers will not reopen
   * a file for a page, so this is a reminder of what to choose; the file's contents are never kept.
   */
  let { history, loaded, onForget }: {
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
            <span class="meta">{trNumber(entry.spools)} {tr("app.ins.spoolsNoun", { count: entry.spools })}, {formatFileSize(entry.size)}, {formatLoadedDate(entry.loadedAt)}</span>
          </span>
          <ButtonRoot class="forget" aria-label={tr("app.load.history.forgetLabel", { service: SOURCE_LABELS[entry.source] })} onclick={() => { onForget(entry.source); void focusHeading("file-history-title"); }}>{tr("app.load.history.forget")}</ButtonRoot>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .file-history { border-block-start: 1px solid var(--line); display: grid; gap: .3rem; margin-block-start: 1rem; padding-block-start: .85rem; }
  h3 { font-size: .84rem; font-weight: 650; margin: 0; }
  .hint { color: var(--muted); font-size: .76rem; margin: 0; }
  ul { display: grid; gap: .2rem; list-style: none; margin: .2rem 0 0; padding: 0; }
  li { align-items: center; display: flex; gap: .6rem; justify-content: space-between; min-block-size: 40px; }
  .entry { display: flex; flex-wrap: wrap; font-size: .8rem; gap: .1rem .5rem; min-inline-size: 0; }
  .service { color: var(--muted); font-weight: 620; }
  strong { font-weight: 620; overflow-wrap: anywhere; }
  .meta { color: var(--muted); }
  :global(.forget) { background: none; border: 0; border-radius: 6px; color: var(--accent-text); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 620; min-block-size: 36px; padding: .3rem .4rem; text-decoration: underline; text-underline-offset: 3px; }
  :global(.forget:hover) { text-decoration-thickness: 2px; }
  :global(.forget:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
</style>
