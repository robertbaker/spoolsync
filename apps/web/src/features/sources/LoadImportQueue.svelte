<script lang="ts">
  import { tr, trNumber } from "../../i18n";
  import { SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";
  import { isPendingImport, type ImportNotice, type ImportTask } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { focusHeading } from "./focus-heading";
  import LoadFilePreview from "./LoadFilePreview.svelte";

  /** Files being read: what each one turned out to be, and what to do when it needs help. */
  let {
    tasks,
    isProcessing,
    onMap,
    onChoose,
    onClear,
  }: {
    tasks: readonly ImportTask<File>[];
    isProcessing: boolean;
    onMap: (task: ImportTask<File>) => void;
    onChoose: (task: ImportTask<File>, source: SourceId) => void | Promise<void>;
    onClear: () => void;
  } = $props();

  const pendingCount = $derived(tasks.filter(isPendingImport).length);

  function statusText(task: ImportTask): string {
    if (task.status === "loaded") return tr("app.load.status.loaded", { count: task.spoolCount ?? 0 });
    return tr(`app.load.status.${task.status}`);
  }

  function noticeText(notice: ImportNotice): string {
    switch (notice.kind) {
      case "too-big":
        return tr("app.load.msg.tooBig");
      case "batch-full":
        return tr("app.load.msg.batch", { count: notice.count });
      case "reread":
        return tr("app.load.msg.reread");
      case "ambiguous":
        return tr("app.load.msg.ambiguous");
      case "unknown":
        return tr("app.load.msg.unknown");
      case "unknown-mappable":
        return tr("app.load.msg.unknownMappable");
      case "source-changed":
        return tr("app.load.msg.changed", { service: SOURCE_LABELS[notice.source] });
      case "failed":
        return notice.message ?? tr("app.load.msg.unreadable");
      case "loaded":
        return [
          notice.mapped ? tr("app.load.msg.mapped") : "",
          notice.warnings ? tr("app.load.msg.notes", { count: notice.warnings }) : "",
        ].filter(Boolean).join(" ");
    }
  }
</script>

<section class="import-queue" aria-labelledby="queue-title">
  <div class="section-heading">
    <div>
      <h2 id="queue-title">{tr("app.load.queue.title")}</h2>
      <p role="status" aria-live="polite">{pendingCount ? tr("app.load.queue.pending", { count: pendingCount }) : tr("app.load.queue.done")}</p>
    </div>
    {#if pendingCount === 0}
      <ButtonRoot class="text-action" onclick={() => { onClear(); void focusHeading("queue-title"); }}>{tr("app.load.queue.clear")}</ButtonRoot>
    {/if}
  </div>
  <ul class="activity-list">
    {#each tasks as task (task.id)}
      <li class="activity-row" class:error-row={task.status === "error"}>
        <span class="activity-dot" class:active-dot={task.status === "reading"} class:success-dot={task.status === "loaded"} class:error-dot={task.status === "error"} aria-hidden="true"></span>
        <div class="activity-copy">
          <strong>{task.file.name}</strong>
          <span>{task.source ? SOURCE_LABELS[task.source] : statusText(task)}</span>
          {#if task.notice && noticeText(task.notice)}<p>{noticeText(task.notice)}</p>{/if}
          {#if task.status === "error" && task.mappable}
            <div class="map-action">
              <ButtonRoot class="choice-button" onclick={() => onMap(task)}>{tr("app.load.queue.map")}</ButtonRoot>
            </div>
          {/if}
          {#if task.status === "loaded" && task.result}
            <LoadFilePreview result={task.result} fileName={task.file.name} />
          {/if}
          {#if task.status === "choice" && task.candidates}
            <fieldset class="source-choice">
              <legend>{tr("app.load.queue.which")}</legend>
              {#each task.candidates as candidate (candidate.source)}
                <ButtonRoot
                  class="choice-button"
                  onclick={() => void onChoose(task, candidate.source)}
                  disabled={isProcessing}
                >
                  <span>{SOURCE_LABELS[candidate.source]}</span>
                  <span class="candidate-count">{trNumber(candidate.spoolCount)} {tr("app.ins.spoolsNoun", { count: candidate.spoolCount })}</span>
                </ButtonRoot>
              {/each}
            </fieldset>
          {/if}
        </div>
        <span class="activity-status" role="status">{statusText(task)}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .import-queue { border-block-start: 1px solid var(--line); margin-block-start: 2.4rem; padding-block-start: 1.45rem; }
  .section-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
  .section-heading p { color: var(--muted); font-size: .94rem; margin-block-start: .55rem; }
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 640; letter-spacing: -.02em; }
  .activity-list { list-style: none; margin: 1rem 0 0; padding: 0; }
  .activity-row { align-items: center; border-block-start: 1px solid var(--line); display: flex; gap: .85rem; min-height: 68px; padding: .8rem .25rem; }
  .activity-copy { display: flex; flex: 1; flex-direction: column; gap: .18rem; min-width: 0; }
  .activity-copy strong { font-size: .9rem; font-weight: 620; overflow-wrap: anywhere; }
  .activity-copy > span { color: var(--muted); font-size: .8rem; }
  .activity-copy p { color: var(--muted); font-size: .82rem; margin-block-start: .3rem; overflow-wrap: anywhere; }
  .error-row .activity-copy p { color: var(--danger); }
  .error-row { background: color-mix(in oklab, var(--danger) 5%, transparent); border-radius: 8px; }
  .error-row .activity-status { color: var(--danger); font-weight: 620; }
  .activity-copy > span { overflow-wrap: anywhere; }
  .activity-status { color: var(--muted); font-size: .78rem; white-space: nowrap; }
  .activity-dot { background: var(--line-strong); border-radius: 50%; flex: 0 0 9px; height: 9px; }
  .activity-dot.active-dot { background: var(--accent); }
  @media (prefers-reduced-motion: no-preference) {
    .activity-dot.active-dot { animation: pulse 1.1s ease-in-out infinite alternate; }
  }
  .activity-dot.success-dot { background: var(--success); }
  .activity-dot.error-dot { background: var(--danger); }
  .error-row .activity-copy > span { color: var(--danger); }
  .map-action { margin-block-start: .5rem; }
  .source-choice { border: 0; display: flex; flex-wrap: wrap; gap: .45rem; margin: .75rem 0 .2rem; padding: 0; }
  .source-choice legend { color: var(--ink); font-size: .82rem; font-weight: 620; margin-block-end: .45rem; }
  .candidate-count { color: var(--muted); font-size: .74rem; }
  @keyframes pulse { to { opacity: .35; } }
  @media (max-width: 680px) {
    .activity-row { align-items: start; flex-wrap: wrap; }
    .activity-status { inline-size: 100%; padding-inline-start: calc(9px + .85rem); white-space: normal; }
    .section-heading { align-items: start; flex-wrap: wrap; }
  }
</style>
