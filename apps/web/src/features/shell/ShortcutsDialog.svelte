<script lang="ts">
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { SHORTCUTS } from "./shell-shortcuts";
  import { shell } from "./shell-state.svelte";
  import ShellDialog from "./ShellDialog.svelte";

  let close = $state<HTMLButtonElement>();
</script>

<ShellDialog
  bind:open={shell.shortcutsOpen}
  labelledby="shortcuts-title"
  width="32rem"
  onopen={() => close?.focus()}
>
  <h2 id="shortcuts-title" class="shortcuts-title">{tr("app.keys.title")}</h2>
  <dl>
    {#each SHORTCUTS as [keys, description] (keys)}
      <div>
        <dt><kbd>{keys.replace(" then ", ` ${tr("app.keys.then")} `)}</kbd></dt>
        <dd>{tr(description)}</dd>
      </div>
    {/each}
  </dl>
  <p class="shortcuts-note">{tr("app.keys.note")}</p>
  <div class="shortcuts-actions">
    <ButtonRoot
      ref={(el) => {
        close = el ?? undefined;
      }}
      class="button secondary"
      onclick={() => (shell.shortcutsOpen = false)}
    >
      {tr("app.keys.close")}
    </ButtonRoot>
  </div>
</ShellDialog>

<style>
  .shortcuts-title {
    margin: 0;
    color: var(--ink);
    font-size: 1.25rem;
    font-weight: 760;
    letter-spacing: -0.025em;
  }

  dl {
    display: grid;
    gap: 0.5rem;
    margin: 1rem 0 0;
  }

  dl div {
    display: grid;
    grid-template-columns: minmax(7.5rem, auto) 1fr;
    gap: 0.75rem;
    align-items: baseline;
    border-block-end: 1px solid var(--line);
    padding-block-end: 0.55rem;
  }

  dl div:last-child {
    border-block-end: 0;
    padding-block-end: 0;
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
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: var(--surface-elevated);
    box-shadow:
      var(--shadow-xs),
      0 1px 0 var(--line-strong);
    padding: 0.14rem 0.5rem;
    color: var(--ink);
    font-family: ui-monospace, monospace;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .shortcuts-note {
    margin: 1rem 0 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 0.6rem 0.8rem;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
    text-wrap: pretty;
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

    .shortcuts-actions :global(.button) {
      flex: 1;
    }
  }
</style>
