<script lang="ts">
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { onMount, tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { tr } from "../../i18n";
  import SyncHistoryChanges from "./SyncHistoryChanges.svelte";
  import SyncHistoryComparison from "./SyncHistoryComparison.svelte";

  let {
    steps,
    preview,
    compare,
    onRestore,
    onClose,
  }: {
    steps: ReturnType<SyncSession["historyTimeline"]>;
    preview: SyncSession["previewHistory"];
    compare: SyncSession["compareHistory"];
    onRestore: (position: number) => void;
    onClose: () => void;
  } = $props();

  const uid = $props.id();
  let selected = $state<number>();
  let comparing = $state(false);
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
    <div class="button-row">
      {#if steps.length > 1}
        <ToggleButton
          label={tr("app.hist.compare")}
          pressed={comparing}
          onclick={() => (comparing = !comparing)}
        />
      {/if}
      <ButtonRoot class="button secondary" onclick={onClose}>{tr("app.hist.close")}</ButtonRoot>
    </div>
  </header>
  {#if comparing && steps.length > 1}
    <SyncHistoryComparison {steps} {compare} previewed={selected} />
  {:else if steps.length > 1}
    <div class="layout">
      <ol aria-label={tr("app.hist.steps")}>
        {#each latestFirst as step (step.position)}
          <li>
            {#if step.current}
              <span class="step current" aria-current="step">
                <strong>{step.label || tr("app.hist.start")}</strong><small>
                  {tr("app.hist.current")}
                </small>
              </span>
            {:else}
              <ToggleRoot
                class="step"
                pressed={selected === step.position}
                onPressedChange={() => select(step.position)}
              >
                <strong>{step.label || tr("app.hist.start")}</strong><small>
                  {tr("app.hist.step", { position: step.position })}
                </small>
              </ToggleRoot>
            {/if}
          </li>
        {/each}
      </ol>
      <section class="preview" aria-labelledby={`${uid}-preview`}>
        <h3 id={`${uid}-preview`} tabindex="-1" bind:this={previewHeading}>
          {selected === undefined
            ? tr("app.hist.preview")
            : tr("app.hist.previewN", { position: selected })}
        </h3>
        {#if selected === undefined}
          <p>{tr("app.hist.choose")}</p>
        {:else if changes}
          <SyncHistoryChanges
            {changes}
            firstLabel={tr("app.hist.currentCol")}
            secondLabel={tr("app.hist.atStep")}
            empty={tr("app.hist.same")}
          />
          <ButtonRoot class="button" onclick={() => onRestore(selected!)}>
            {tr("app.hist.return")}
          </ButtonRoot>
        {/if}
      </section>
    </div>
  {:else}
    <p>{tr("app.hist.empty")}</p>
  {/if}
</section>

<style>
  .history {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    padding: clamp(14px, 3vw, 22px);
    margin-block-start: 12px;
  }
  .panel-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-block-end: 14px;
    padding-block-end: 10px;
    border-block-end: 1px solid var(--line);
  }
  h2,
  h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  h2:focus-visible,
  h3:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
    border-radius: 4px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    gap: 14px;
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
  ol {
    max-block-size: 27rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }
  ol li + li {
    margin-block-start: 4px;
  }
  :global(.step) {
    display: grid;
    inline-size: 100%;
    text-align: start;
    gap: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    padding: 9px 12px;
    font: inherit;
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out);
  }
  :global(button.step) {
    cursor: pointer;
    min-block-size: 44px;
  }
  :global(button.step:hover),
  :global(button.step[aria-pressed="true"]) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
  }
  .step.current {
    border-color: var(--line-strong);
    border-inline-start: 4px solid var(--primary);
    background: var(--surface-subtle);
  }
  :global(button.step:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .preview {
    border-inline-start: 1px solid var(--line);
    padding-inline-start: 14px;
  }
  .preview :global(.button) {
    inline-size: fit-content;
  }
  :global(.step strong) {
    text-transform: capitalize;
  }
  small,
  p {
    color: var(--muted);
  }
  .preview > p {
    margin: 8px 0 0;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    padding: 14px;
    font-size: 13px;
    line-height: 1.5;
  }
  .preview {
    min-inline-size: 0;
  }
  .preview :global(ul) {
    max-block-size: 23rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }
  @media (max-width: 650px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    ol {
      max-block-size: 12rem;
    }
    .preview {
      border-inline-start: 0;
      padding-inline-start: 0;
    }
    .preview :global(ul) {
      max-block-size: none;
    }
  }
</style>
