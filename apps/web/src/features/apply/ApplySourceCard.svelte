<script lang="ts">
  import type { PlannedChange } from "@spoolsync/core/core/compare";
  import type { WritableSourceId } from "@spoolsync/core/core/model";
  import type { Snippet } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import PlanDetails from "./PlanDetails.svelte";
  import type { ExtraDownloadAction } from "./source-actions";

  let {
    source,
    label,
    changes,
    excluded,
    updates,
    creations,
    action,
    remote,
    disabled,
    selectionDisabled,
    corrections,
    options,
    extraActions = [],
    note = "",
    onAction,
    onExtraDownload,
    onSelection,
  }: {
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
    <p>
      {tr("app.card.updates", { count: updates })}{#if !corrections}
        <span aria-hidden="true">{" · "}</span>{tr("app.card.creations", { count: creations })}
      {/if}
    </p>
  </header>
  <PlanDetails
    sourceLabel={label}
    {changes}
    {excluded}
    disabled={selectionDisabled}
    {onSelection}
    startOpen={corrections}
  />
  {#if options}{@render options(source)}{/if}
  <footer>
    <div class="button-row">
      <ButtonRoot class={`button${remote ? " write" : ""}`} {disabled} onclick={onAction}>
        {action}
      </ButtonRoot>
      {#each extraActions as extra (extra.label)}
        <ButtonRoot
          class="button secondary"
          disabled={extra.disabled}
          onclick={() => onExtraDownload?.(extra.alternateIndex)}
        >
          {extra.label}
        </ButtonRoot>
      {/each}
    </div>
    {#if note}
      <p class="source-note">{note}</p>
    {/if}
  </footer>
</article>

<style>
  article {
    min-inline-size: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    padding: clamp(16px, 3vw, 22px);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }
  article:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    justify-content: space-between;
    padding-block-end: 10px;
    border-block-end: 1px solid var(--line);
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 16.5px;
    font-weight: 720;
    letter-spacing: -0.02em;
  }
  header p {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 3px 10px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 640;
    font-variant-numeric: tabular-nums;
  }
  p {
    color: var(--muted);
    font-size: 13px;
  }
  footer {
    margin-block-start: 14px;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--line);
  }
  .source-note {
    margin-block-start: 8px;
    font-size: 12px;
    line-height: 1.5;
  }
  :global(.button.write) {
    border-color: var(--danger);
    background: var(--danger);
    color: var(--paper);
  }
  :global(.button.write:hover:not(:disabled)) {
    filter: brightness(1.06);
    box-shadow: 0 4px 14px -2px color-mix(in oklab, var(--danger) 32%, transparent);
  }
  @media (max-width: 600px) {
    footer :global(.button) {
      inline-size: 100%;
    }
  }
  @media print {
    article {
      break-inside: avoid-page;
      background: none;
    }
    footer {
      display: none;
    }
  }
</style>
