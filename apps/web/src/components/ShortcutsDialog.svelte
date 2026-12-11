<script lang="ts">
  import { SHORTCUTS } from "../lib/shell-shortcuts";
  import { shell } from "../lib/shell-state.svelte";
  import ShellDialog from "./ShellDialog.svelte";
  import { ButtonRoot } from "./starwind-primitives/button";

  let close = $state<HTMLButtonElement>();
</script>

<ShellDialog bind:open={shell.shortcutsOpen} labelledby="shortcuts-title" width="32rem" onopen={() => close?.focus()}>
  <h2 id="shortcuts-title" class="shortcuts-title">Keyboard shortcuts</h2>
  <dl>
    {#each SHORTCUTS as [keys, description] (keys)}
      <div>
        <dt><kbd>{keys}</kbd></dt>
        <dd>{description}</dd>
      </div>
    {/each}
  </dl>
  <p class="shortcuts-note">Letter shortcuts are off while you type in a field.</p>
  <div class="shortcuts-actions">
    <ButtonRoot ref={(el) => { close = el ?? undefined; }} class="button secondary" onclick={() => (shell.shortcutsOpen = false)}>Close</ButtonRoot>
  </div>
</ShellDialog>

<style>
  .shortcuts-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 750;
    letter-spacing: -0.02em;
  }

  dl {
    display: grid;
    gap: 0.625rem;
    margin: 1rem 0 0;
  }

  dl div {
    display: grid;
    grid-template-columns: minmax(6.5rem, auto) 1fr;
    gap: 0.75rem;
    align-items: baseline;
  }

  dt,
  dd {
    margin: 0;
  }

  dd {
    color: var(--muted);
    font-size: 14px;
    line-height: 1.45;
  }

  kbd {
    display: inline-block;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: var(--secondary);
    padding: 0.125rem 0.5rem;
    font-family: ui-monospace, monospace;
    font-size: 12px;
    white-space: nowrap;
  }

  .shortcuts-note {
    margin: 1rem 0 0;
    color: var(--muted);
    font-size: 13px;
  }

  .shortcuts-actions {
    display: flex;
    justify-content: flex-end;
    margin-block-start: 1.25rem;
  }

  @media (max-width: 420px) {
    dl div {
      grid-template-columns: 1fr;
      gap: 0.25rem;
    }
  }
</style>
