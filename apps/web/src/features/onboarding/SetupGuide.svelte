<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";
  import { tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { shell } from "../shell/shell-state.svelte";
  import ShellDialog from "../shell/ShellDialog.svelte";
  import { SOURCE_GUIDES } from "../sources/source-guides";
  import { buildSteps, clampStep, dismissSetup, normalizeSelection } from "./setup-steps";

  let selected = $state(new Set<SourceId>());
  let index = $state(0);
  let heading = $state<HTMLHeadingElement>();

  const steps = $derived(buildSteps(selected));
  const position = $derived(clampStep(index, steps));
  const step = $derived(steps[position]!);
  const last = $derived(position === steps.length - 1);
  const chosen = $derived(normalizeSelection(selected));

  function reset(): void {
    index = 0;
    heading?.focus();
  }

  async function move(to: number): Promise<void> {
    index = to;
    await tick();
    heading?.focus();
  }

  function toggle(source: SourceId, checked: boolean): void {
    const next = new Set(selected);
    if (checked) next.add(source);
    else next.delete(source);
    selected = next;
  }

  function close(): void {
    shell.setupOpen = false;
  }

  /** Waits for a screen to render after a route change, then returns its file picker. */
  async function findPicker(): Promise<HTMLInputElement | null> {
    for (let attempt = 0; attempt < 20; attempt++) {
      await tick();
      const picker = document.querySelector<HTMLInputElement>("#main-content input[type=file]");
      if (picker) return picker;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return null;
  }

  async function chooseFiles(): Promise<void> {
    close();
    if (!location.hash.startsWith("#/load")) location.hash = "/load";
    // Still inside the click's user activation, so the browser lets the picker open.
    (await findPicker())?.click();
  }

  function openSources(): void {
    close();
    location.hash = "/load";
  }
</script>

<ShellDialog
  bind:open={shell.setupOpen}
  labelledby="setup-title"
  width="34rem"
  onopen={reset}
  onclose={dismissSetup}
>
  <div class="setup-header">
    <div class="setup-progress-group">
      <p class="setup-progress" role="status">
        {tr("wizard.progress", { current: position + 1, total: steps.length })}
      </p>
      <div class="setup-dots" aria-hidden="true">
        {#each steps as _, dot (dot)}
          <span class:done={dot <= position}></span>
        {/each}
      </div>
    </div>
    <ButtonRoot class="setup-close" aria-label={tr("app.common.close")} onclick={close}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </ButtonRoot>
  </div>
  {#if step.kind === "choose"}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>{tr("wizard.choose.title")}</h2>
    <p class="setup-hint">{tr("app.setup.chooseHint")}</p>
    <fieldset>
      <legend class="visually-hidden">{tr("wizard.choose.legend")}</legend>
      <div class="setup-apps">
        {#each SOURCE_IDS as source (source)}
          <label class="setup-app">
            <input
              type="checkbox"
              checked={selected.has(source)}
              onchange={(event) => toggle(source, event.currentTarget.checked)}
            />
            <span>
              <span class="setup-app-name">{SOURCE_LABELS[source]}</span>
              <span class="setup-app-kind">{SOURCE_GUIDES[source].kind}</span>
            </span>
          </label>
        {/each}
      </div>
    </fieldset>
  {:else if step.kind === "guide"}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>
      {tr("wizard.guide.title", { app: SOURCE_LABELS[step.source] })}
    </h2>
    <p class="setup-hint">
      {tr("wizard.guide.fileType", { kind: SOURCE_GUIDES[step.source].kind })}
    </p>
    <p class="setup-how">{SOURCE_GUIDES[step.source].how}</p>
    {#if step.source === "spoolman"}
      <p class="setup-hint">{tr("app.setup.spoolmanHint")}</p>
    {/if}
  {:else}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>{tr("app.setup.loadTitle")}</h2>
    <p class="setup-hint">
      {chosen.length
        ? tr("app.setup.loadSome", { apps: chosen.map((id) => SOURCE_LABELS[id]).join(", ") })
        : tr("app.setup.loadNone")}
    </p>
    <div class="button-row setup-load">
      <ButtonRoot class="button" onclick={chooseFiles}>{tr("wizard.load.choose")}</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={openSources}>
        {tr("app.setup.connections")}
      </ButtonRoot>
    </div>
    <p class="setup-hint">{tr("app.setup.privacy")}</p>
  {/if}

  <div class="setup-actions">
    <ButtonRoot class="setup-skip" onclick={close}>{tr("app.setup.dontShow")}</ButtonRoot>
    <div class="button-row">
      <ButtonRoot
        class="button secondary"
        disabled={position === 0}
        onclick={() => move(position - 1)}
      >
        {tr("wizard.back")}
      </ButtonRoot>
      {#if last}
        <ButtonRoot class="button secondary" onclick={close}>{tr("wizard.done")}</ButtonRoot>
      {:else if step.kind === "choose" && selected.size === 0}
        <ButtonRoot class="button" onclick={() => move(steps.length - 1)}>
          {tr("app.setup.skip")}
        </ButtonRoot>
      {:else}
        <ButtonRoot class="button" onclick={() => move(position + 1)}>
          {tr("wizard.next")}
        </ButtonRoot>
      {/if}
    </div>
  </div>
</ShellDialog>

<style>
  .setup-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-block-end: 0.5rem;
  }

  .setup-progress-group {
    display: grid;
    flex: 1;
    min-inline-size: 0;
    gap: 0.375rem;
  }

  .setup-dots {
    display: flex;
    gap: 0.25rem;
    max-inline-size: 12rem;
    min-block-size: 4px;
  }

  .setup-dots span {
    flex: 1;
    block-size: 4px;
    border-radius: 999px;
    background: var(--secondary);
    transition: background-color 0.2s ease-out;
  }

  .setup-dots span.done {
    background: var(--primary);
  }

  .setup-progress {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  :global(.setup-close) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 32px;
    block-size: 32px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }

  :global(.setup-close:focus-visible),
  :global(.setup-skip:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  :global(.setup-close:hover) {
    border-color: var(--line);
    background: var(--secondary);
    color: var(--ink);
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    outline: none;
  }

  .setup-hint {
    margin: 0.375rem 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.5;
    text-wrap: pretty;
  }

  .setup-how {
    margin: 0.75rem 0 0;
    font-size: 14px;
    line-height: 1.6;
  }

  fieldset {
    margin: 1rem 0 0;
    border: 0;
    padding: 0;
  }

  .setup-apps {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
    gap: 0.5rem;
    max-block-size: min(26rem, 50dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding: 2px;
  }

  .setup-app {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-block-size: 46px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    padding: 0.55rem 0.85rem;
    cursor: pointer;
    font-size: 14px;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  .setup-app:hover {
    border-color: var(--line-strong);
    background: var(--surface-subtle);
    box-shadow: var(--shadow-sm);
  }

  .setup-app:has(:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }

  @media (max-width: 440px) {
    .setup-actions > :global(.button-row) {
      inline-size: 100%;
    }

    .setup-actions > :global(.button-row > .button) {
      flex: 1;
    }
  }

  .setup-app:has(:checked) {
    border-color: var(--primary);
    background: var(--accent-soft);
    box-shadow: 0 0 0 1px color-mix(in oklab, var(--primary) 30%, transparent);
  }

  .setup-app input {
    flex: none;
    inline-size: 1rem;
    block-size: 1rem;
  }

  .setup-app-name {
    display: block;
    font-weight: 600;
  }

  .setup-app-kind {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }

  .setup-load {
    margin-block: 1rem 0.25rem;
  }

  .setup-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-block-start: 1.5rem;
    border-block-start: 1px solid var(--line);
    padding-block-start: 1rem;
  }

  :global(.setup-skip) {
    min-block-size: 42px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    padding: 0 0.75rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 13.5px;
  }

  :global(.setup-skip:hover) {
    background: var(--secondary);
    color: var(--ink);
  }
</style>
