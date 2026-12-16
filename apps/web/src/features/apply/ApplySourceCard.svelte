<script lang="ts">
  import { tr } from "../../i18n";
  import type { Snippet } from "svelte";
  import type { PlannedChange } from "@spoolsync/core/core/compare";
  import type { WritableSourceId } from "@spoolsync/core/core/model";
  import type { ExtraDownloadAction } from "./source-actions";
  import PlanDetails from "./PlanDetails.svelte";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

  let { source, label, changes, excluded, updates, creations, action, remote, disabled, selectionDisabled,
    corrections, options, extraActions = [], note = "", onAction, onExtraDownload, onSelection }: {
    source: WritableSourceId;
    label: string;
    changes: readonly PlannedChange[];
    excluded: ReadonlySet<string>;
    updates: number;
    creations: number;
    action: string;
    remote: boolean;
    disabled: boolean;
    selectionDisabled: boolean;
    corrections: boolean;
    options?: Snippet<[WritableSourceId]>;
    extraActions?: readonly ExtraDownloadAction[];
    note?: string;
    onAction: () => void;
    onExtraDownload?: (alternateIndex?: number) => void;
    onSelection: (keys: readonly string[], include: boolean) => void;
  } = $props();
</script>

<article>
  <header>
    <h3>{label}</h3>
    <p>{tr("app.card.updates", { count: updates })}{#if !corrections}<span aria-hidden="true">{" · "}</span>{tr("app.card.creations", { count: creations })}{/if}</p>
  </header>
  <PlanDetails sourceLabel={label} {changes} {excluded} disabled={selectionDisabled} {onSelection} startOpen={corrections} />
  {#if options}{@render options(source)}{/if}
  <footer>
    <div class="button-row">
      <ButtonRoot class={`button${remote ? " write" : ""}`} {disabled} onclick={onAction}>{action}</ButtonRoot>
      {#each extraActions as extra (extra.label)}
        <ButtonRoot
          class="button secondary"
          disabled={extra.disabled}
          onclick={() => onExtraDownload?.(extra.alternateIndex)}
        >{extra.label}</ButtonRoot>
      {/each}
    </div>
    {#if note}
      <p class="source-note">{note}</p>
    {/if}
  </footer>
</article>

<style>
  article { min-inline-size: 0; border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); padding: clamp(14px, 3vw, 20px); }
  header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; justify-content: space-between; }
  h3, p { margin: 0; }
  h3 { font-size: 16px; }
  p { color: var(--muted); font-size: 13px; }
  footer { margin-block-start: 10px; }
  .source-note { margin-block-start: 8px; font-size: 12px; line-height: 1.5; }
  :global(.button.write) { background: var(--danger); color: var(--paper); }
  :global(.button.write:hover:not(:disabled)) { opacity: .9; }
  @media (max-width: 600px) {
    footer :global(.button) { inline-size: 100%; }
  }
  @media print {
    article { break-inside: avoid-page; background: none; }
    footer { display: none; }
  }
</style>
