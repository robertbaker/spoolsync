<script lang="ts">
  import { tick } from "svelte";
  import { SOURCE_IDS, SOURCE_LABELS, type SourceId } from "@spoolsync/core/core/model";
  import { SOURCE_GUIDES } from "~/lib/source-guides";
  import { buildSteps, clampStep, dismissSetup, normalizeSelection } from "~/scripts/setup/steps";

  import { shell } from "../lib/shell-state.svelte";
  import ShellDialog from "./ShellDialog.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";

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

<ShellDialog bind:open={shell.setupOpen} labelledby="setup-title" width="34rem" onopen={reset} onclose={dismissSetup}>
  <p class="setup-progress" role="status">Step {position + 1} of {steps.length}</p>
  {#if step.kind === "choose"}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>Which apps do you use?</h2>
    <p class="setup-hint">Pick each app that holds part of your filament inventory, and the guide shows where to find its export.</p>
    <fieldset>
      <legend class="visually-hidden">Apps you use</legend>
      <div class="setup-apps">
        {#each SOURCE_IDS as source (source)}
          <label class="setup-app">
            <input type="checkbox" checked={selected.has(source)}
              onchange={(event) => toggle(source, event.currentTarget.checked)} />
            <span>
              <span class="setup-app-name">{SOURCE_LABELS[source]}</span>
              <span class="setup-app-kind">{SOURCE_GUIDES[source].kind}</span>
            </span>
          </label>
        {/each}
      </div>
    </fieldset>
  {:else if step.kind === "guide"}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>Export from {SOURCE_LABELS[step.source]}</h2>
    <p class="setup-hint">File type: {SOURCE_GUIDES[step.source].kind}</p>
    <p class="setup-how">{SOURCE_GUIDES[step.source].how}</p>
    {#if step.source === "spoolman"}
      <p class="setup-hint">You can also connect to your Spoolman server directly from Add sources.</p>
    {/if}
  {:else}
    <h2 id="setup-title" tabindex="-1" bind:this={heading}>Load your inventory</h2>
    <p class="setup-hint">
      {chosen.length
        ? `Choose the export files from ${chosen.map((id) => SOURCE_LABELS[id]).join(", ")}, several at once if you like.`
        : "Choose export files from any supported app, or connect to a service directly."}
    </p>
    <div class="button-row setup-load">
      <ButtonRoot class="button" onclick={chooseFiles}>Choose export files</ButtonRoot>
      <ButtonRoot class="button secondary" onclick={openSources}>See connection options</ButtonRoot>
    </div>
    <p class="setup-hint">Files are read in this browser tab and are never uploaded.</p>
  {/if}

  <div class="setup-actions">
    <ButtonRoot class="setup-skip" onclick={close}>Don’t show again</ButtonRoot>
    <div class="button-row">
      <ButtonRoot class="button secondary" disabled={position === 0} onclick={() => move(position - 1)}>Back</ButtonRoot>
      {#if last}
        <ButtonRoot class="button secondary" onclick={close}>Done</ButtonRoot>
      {:else if step.kind === "choose" && selected.size === 0}
        <ButtonRoot class="button" onclick={() => move(steps.length - 1)}>Skip to loading</ButtonRoot>
      {:else}
        <ButtonRoot class="button" onclick={() => move(position + 1)}>Next</ButtonRoot>
      {/if}
    </div>
  </div>
</ShellDialog>

<style>
  .setup-progress {
    margin: 0 0 0.5rem;
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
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
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: 0.5rem;
    max-block-size: min(26rem, 50dvh);
    overflow-y: auto;
    padding: 2px;
  }

  .setup-app {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-block-size: 44px;
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.5rem 0.75rem;
    cursor: pointer;
    font-size: 14px;
  }

  .setup-app:hover {
    background: var(--secondary);
  }

  .setup-app:has(:checked) {
    border-color: var(--primary);
    background: var(--accent-soft);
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
