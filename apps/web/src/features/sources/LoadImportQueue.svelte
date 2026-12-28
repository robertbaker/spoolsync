<script lang="ts">
  import { SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";
  import { isPendingImport, type ImportNotice, type ImportTask } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trNumber } from "../../i18n";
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
    if (task.status === "loaded")
      return tr("app.load.status.loaded", { count: task.spoolCount ?? 0 });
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
        ]
          .filter(Boolean)
          .join(" ");
    }
  }
</script>

<section class="import-queue" aria-labelledby="queue-title">
  <div class="section-heading">
    <div>
      <h2 id="queue-title">{tr("app.load.queue.title")}</h2>
      <p role="status" aria-live="polite">
        {pendingCount
          ? tr("app.load.queue.pending", { count: pendingCount })
          : tr("app.load.queue.done")}
      </p>
    </div>
    {#if pendingCount === 0}
      <ButtonRoot
        class="text-action"
        onclick={() => {
          onClear();
          void focusHeading("queue-title");
        }}
      >
        {tr("app.load.queue.clear")}
      </ButtonRoot>
    {/if}
  </div>
  <ul class="activity-list">
    {#each tasks as task (task.id)}
      <li class="activity-row" class:error-row={task.status === "error"}>
        <span
          class="activity-dot"
          class:active-dot={task.status === "reading"}
          class:success-dot={task.status === "loaded"}
          class:error-dot={task.status === "error"}
          aria-hidden="true"
        ></span>
        <div class="activity-copy">
          <strong>{task.file.name}</strong>
          <span>{task.source ? SOURCE_LABELS[task.source] : statusText(task)}</span>
          {#if task.notice && noticeText(task.notice)}<p>{noticeText(task.notice)}</p>{/if}
          {#if task.status === "error" && task.mappable}
            <div class="map-action">
              <ButtonRoot class="choice-button" onclick={() => onMap(task)}>
                {tr("app.load.queue.map")}
              </ButtonRoot>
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
                  <span class="candidate-count">
                    {trNumber(candidate.spoolCount)}
                    {tr("app.ins.spoolsNoun", { count: candidate.spoolCount })}
                  </span>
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
  .import-queue {
    border-block-start: 1px solid var(--line);
    margin-block-start: 2.4rem;
    padding-block-start: 1.45rem;
  }
  .section-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
  }
  .section-heading p {
    color: var(--muted);
    font-size: 0.9rem;
    margin-block-start: 0.35rem;
    font-variant-numeric: tabular-nums;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.08rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .activity-list {
    display: grid;
    gap: 0.6rem;
    list-style: none;
    margin: 1rem 0 0;
    padding: 0;
  }
  .activity-row {
    align-items: flex-start;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    display: flex;
    gap: 0.85rem;
    min-height: 64px;
    padding: 0.85rem 1rem;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .activity-row:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .activity-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.18rem;
    min-width: 0;
  }
  .activity-copy strong {
    font-size: 0.9rem;
    font-weight: 660;
    overflow-wrap: anywhere;
  }
  .activity-copy > span {
    color: var(--muted);
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
  .activity-copy p {
    color: var(--muted);
    font-size: 0.82rem;
    margin-block-start: 0.3rem;
    overflow-wrap: anywhere;
    line-height: 1.45;
  }
  .error-row {
    background: color-mix(in oklab, var(--danger) 5%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 30%, var(--line));
    border-inline-start: 3px solid var(--danger);
  }
  .error-row .activity-copy p,
  .error-row .activity-copy > span {
    color: var(--danger);
  }
  .error-row .activity-status {
    color: var(--danger);
    font-weight: 660;
  }
  .activity-status {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    font-weight: 640;
    padding: 0.18rem 0.65rem;
    white-space: nowrap;
  }
  .error-row .activity-status {
    background: color-mix(in oklab, var(--danger) 10%, var(--paper));
    border-color: color-mix(in oklab, var(--danger) 30%, transparent);
  }
  .activity-dot {
    background: var(--line-strong);
    border-radius: 50%;
    flex: 0 0 9px;
    height: 9px;
    margin-block-start: 0.38rem;
  }
  .activity-dot.active-dot {
    background: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 22%, transparent);
  }
  @media (prefers-reduced-motion: no-preference) {
    .activity-dot.active-dot {
      animation: pulse 1.1s ease-in-out infinite alternate;
    }
  }
  .activity-dot.success-dot {
    background: var(--success);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--success) 20%, transparent);
  }
  .activity-dot.error-dot {
    background: var(--danger);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--danger) 20%, transparent);
  }
  .map-action {
    margin-block-start: 0.5rem;
  }
  .source-choice {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin: 0.75rem 0 0.2rem;
    padding: 0.65rem 0.75rem;
  }
  .source-choice legend {
    color: var(--ink);
    font-size: 0.8rem;
    font-weight: 660;
    padding-inline: 0.25rem;
  }
  .candidate-count {
    color: var(--muted);
    font-size: 0.74rem;
    font-variant-numeric: tabular-nums;
  }
  @keyframes pulse {
    to {
      opacity: 0.35;
    }
  }
  @media (max-width: 680px) {
    .activity-row {
      align-items: start;
      flex-wrap: wrap;
    }
    .activity-status {
      margin-inline-start: calc(9px + 0.85rem);
      white-space: normal;
    }
    .section-heading {
      align-items: start;
      flex-wrap: wrap;
    }
  }
</style>
