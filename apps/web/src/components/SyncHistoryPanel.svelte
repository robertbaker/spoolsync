<script lang="ts">
  import { tr } from "../lib/i18n";
  import { onMount, tick } from "svelte";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { describeSyncHistoryChange } from "../lib/sync-history-presentation";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { ToggleRoot } from "./starwind-primitives/toggle";

  let { steps, preview, onRestore, onClose }: {
    steps: ReturnType<SyncSession["historyTimeline"]>;
    preview: SyncSession["previewHistory"];
    onRestore: (position: number) => void;
    onClose: () => void;
  } = $props();

  const uid = $props.id();
  let selected = $state<number>();
  let heading = $state<HTMLHeadingElement>();
  let previewHeading = $state<HTMLHeadingElement>();
  const latestFirst = $derived(steps.toReversed());
  const changes = $derived(selected === undefined ? undefined : preview(selected));

  onMount(() => heading?.focus());

  async function select(position: number): Promise<void> {
    selected = position;
    await tick();
    previewHeading?.focus();
  }
</script>

<section class="history" aria-labelledby={`${uid}-heading`}>
  <header class="panel-header">
    <h2 id={`${uid}-heading`} tabindex="-1" bind:this={heading}>{tr("app.hist.title")}</h2>
    <ButtonRoot class="button secondary" onclick={onClose}>{tr("app.hist.close")}</ButtonRoot>
  </header>
  {#if steps.length > 1}
    <div class="layout">
      <ol aria-label={tr("app.hist.steps")}>
        {#each latestFirst as step (step.position)}
          <li>
            {#if step.current}
              <span class="step current" aria-current="step"><strong>{step.label || tr("app.hist.start")}</strong><small>{tr("app.hist.current")}</small></span>
            {:else}
              <ToggleRoot class="step" pressed={selected === step.position} onPressedChange={() => select(step.position)}>
                <strong>{step.label || tr("app.hist.start")}</strong><small>{tr("app.hist.step", { position: step.position })}</small>
              </ToggleRoot>
            {/if}
          </li>
        {/each}
      </ol>
      <section class="preview" aria-labelledby={`${uid}-preview`}>
        <h3 id={`${uid}-preview`} tabindex="-1" bind:this={previewHeading}>{selected === undefined ? tr("app.hist.preview") : tr("app.hist.previewN", { position: selected })}</h3>
        {#if selected === undefined}
          <p>{tr("app.hist.choose")}</p>
        {:else if changes}
          {#if changes.length}
            <ul aria-label={tr("app.hist.changesLabel")}>
              {#each changes as change (`${change.kind}:${change.key}`)}
                {@const detail = describeSyncHistoryChange(change)}
                <li>
                  <strong>{change.title}</strong>
                  <span>{detail.label}</span>
                  <dl>
                    <div><dt>{tr("app.hist.currentCol")}</dt><dd>{detail.from}</dd></div>
                    <div><dt>{tr("app.hist.atStep")}</dt><dd>{detail.to}</dd></div>
                  </dl>
                </li>
              {/each}
            </ul>
          {:else}
            <p>{tr("app.hist.same")}</p>
          {/if}
          <ButtonRoot class="button" onclick={() => onRestore(selected!)}>{tr("app.hist.return")}</ButtonRoot>
        {/if}
      </section>
    </div>
  {:else}
    <p>{tr("app.hist.empty")}</p>
  {/if}
</section>

<style>
  .history { border: 1px solid var(--line); border-radius: 12px; padding: clamp(12px, 3vw, 20px); margin-block-start: 12px; }
  .panel-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-block-end: 12px; }
  h2, h3 { margin: 0; font-size: 16px; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 12px; }
  ol, ul { list-style: none; padding: 0; margin: 0; overflow-wrap: anywhere; }
  ol { max-block-size: 27rem; overflow-y: auto; scrollbar-gutter: stable; }
  ol li + li { margin-block-start: 4px; }
  :global(.step) { display: grid; inline-size: 100%; text-align: start; gap: 2px; border: 1px solid transparent; border-radius: 8px; padding: 8px 10px; font: inherit; background: var(--paper); color: var(--ink); }
  :global(button.step) { cursor: pointer; min-block-size: 44px; }
  :global(button.step:hover), :global(button.step[aria-pressed="true"]) { background: var(--accent-soft); border-color: var(--primary); }
  .step.current { border-color: var(--line-strong); }
  :global(.step strong) { text-transform: capitalize; }
  small, p, dt { color: var(--muted); }
  .preview { min-inline-size: 0; }
  .preview ul { max-block-size: 23rem; overflow-y: auto; scrollbar-gutter: stable; margin-block: 8px 12px; }
  .preview li { display: grid; gap: 4px; border-block-end: 1px solid var(--line); padding: 8px 0; }
  .preview li > span { color: var(--muted); font-size: 13px; }
  dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 0; }
  dt { font-size: 12px; }
  dd { margin: 0; }
  @media (max-width: 650px) {
    .layout { grid-template-columns: minmax(0, 1fr); }
    ol { max-block-size: 12rem; }
    .preview ul { max-block-size: none; }
  }
</style>
