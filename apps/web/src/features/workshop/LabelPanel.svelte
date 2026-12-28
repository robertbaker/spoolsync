<script lang="ts">
  import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
  import { qrPayload } from "@spoolsync/core/workflow";
  import { tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trNumber } from "../../i18n";
  import { loadLowStockPolicy } from "../inventory/low-stock-storage";
  import { loadMatchDecisions } from "../review/match-decision-storage";
  import {
    WORKSHOP_LABEL_SELECTIONS,
    readLabelOptions,
    patchLabelOptions,
    workshopLabelSpools,
    type LabelOptions,
  } from "./label-options";
  import LabelCard from "./LabelCard.svelte";
  import { LABEL_PRESETS, buildLabel, labelPreset, labelsPerPage } from "./labels";
  import { smallestVersion } from "./qr";

  let { inventories, chosen }: { inventories: readonly LoadResult[]; chosen: CommonSpool | null } =
    $props();

  const PREVIEW_COUNT = 3;
  const A4 = { width: 210, height: 297 };

  let options = $state<LabelOptions>(readLabelOptions());
  let printing = $state(false);
  const decisions = loadMatchDecisions();
  const rule = loadLowStockPolicy();

  const preset = $derived(labelPreset(options.preset));
  const spools = $derived(workshopLabelSpools(inventories, options, { chosen, rule, decisions }));
  const pages = $derived(Math.ceil(spools.length / labelsPerPage(preset, A4)));
  const tooLong = $derived(
    spools.some(
      (spool) => smallestVersion(new TextEncoder().encode(qrPayload(spool)).length) === null,
    ),
  );
  const sheetLabels = $derived(printing ? spools.map(buildLabel) : []);
  const previewLabels = $derived(spools.slice(0, PREVIEW_COUNT).map(buildLabel));

  // The example code sits in <code>, so the sentence is split around it.
  const introParts = $derived(tr("app.labels.intro", { example: "\u0000" }).split("\u0000"));

  function update(patch: Partial<LabelOptions>): void {
    options = { ...options, ...patch };
    patchLabelOptions(patch);
  }

  /** Moves the sheet to the end of `<body>`, so the print stylesheet can hide everything else. */
  function toBody(node: HTMLElement) {
    document.body.append(node);
    return () => node.remove();
  }

  async function printSheet(): Promise<void> {
    if (!spools.length) return;
    printing = true;
    await tick();
    const finish = () => {
      printing = false;
    };
    addEventListener("afterprint", finish, { once: true });
    try {
      window.print();
    } catch {
      removeEventListener("afterprint", finish);
      finish();
    }
  }
</script>

<section class="workshop-card" aria-labelledby="labels-title">
  <h2 class="section-heading" id="labels-title">{tr("app.labels.title")}</h2>
  <p class="intro">{introParts[0]}<code>spoolman:12</code>{introParts[1]}</p>

  <div class="label-options">
    <fieldset>
      <legend>{tr("app.labels.which")}</legend>
      {#each WORKSHOP_LABEL_SELECTIONS as choice (choice)}
        <label class="choice">
          <input
            type="radio"
            name="workshop-label-selection"
            value={choice}
            checked={options.selection === choice}
            disabled={choice === "chosen" && !chosen}
            onchange={() => update({ selection: choice })}
          />
          {tr(`app.labels.sel.${choice}`)}
        </label>
      {/each}
    </fieldset>

    <div class="size-field">
      <label for="workshop-label-size">{tr("app.labels.size")}</label>
      <select
        id="workshop-label-size"
        value={options.preset}
        onchange={(event) => update({ preset: event.currentTarget.value })}
      >
        {#each LABEL_PRESETS as item (item.id)}
          <option value={item.id}>{item.label}</option>
        {/each}
      </select>
      <label class="choice">
        <input
          type="checkbox"
          checked={options.oncePerSpool}
          onchange={(event) => update({ oncePerSpool: event.currentTarget.checked })}
        />
        {tr("app.labels.once")}
      </label>
    </div>
  </div>

  <p class="summary" role="status">
    {#if spools.length}
      {tr("app.labels.summary", {
        count: spools.length,
        pages,
        width: trNumber(preset.widthMm),
        height: trNumber(preset.heightMm),
      })}
      {#if tooLong}{tr("app.labels.tooLong")}{/if}
    {:else if options.selection === "chosen"}
      {tr("app.labels.chooseFirst")}
    {:else}
      {tr("app.labels.none")}
    {/if}
  </p>

  <div class="button-row actions">
    <ButtonRoot class="button" disabled={!spools.length} onclick={printSheet}>
      {tr("app.labels.title")}
    </ButtonRoot>
  </div>

  {#if previewLabels.length}
    <div class="label-preview" aria-label={tr("app.labels.preview")}>
      {#each previewLabels as label (label.payload)}
        <LabelCard {label} {preset} />
      {/each}
    </div>
    {#if spools.length > PREVIEW_COUNT}
      <p class="more">{tr("app.labels.more", { count: spools.length - PREVIEW_COUNT })}</p>
    {/if}
  {/if}
</section>

{#if printing}
  <section
    class="workshop-label-sheet"
    aria-label={tr("app.labels.sheet")}
    data-labels={sheetLabels.length}
    {@attach toBody}
  >
    {#each sheetLabels as label, index (index)}
      <LabelCard {label} {preset} />
    {/each}
  </section>
{/if}

<style>
  .workshop-card {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    min-inline-size: 0;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }

  .workshop-card:hover {
    border-color: var(--line-strong);
  }

  .intro,
  .summary,
  .more {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.55;
  }

  .intro code {
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface-subtle);
    padding: 1px 6px;
    color: var(--ink);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12.5px;
  }

  .summary {
    margin-block-start: 16px;
    border: 1px solid color-mix(in oklab, var(--primary) 24%, var(--line));
    border-inline-start: 3px solid var(--primary);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--accent-soft);
    padding: 10px 14px;
    color: var(--ink);
    font-size: 13px;
    font-weight: 560;
    font-variant-numeric: tabular-nums;
  }

  .label-options {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 28px;
    margin-block-start: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    padding: 14px 16px;
  }

  fieldset {
    margin: 0;
    border: 0;
    padding: 0;
    min-inline-size: 0;
  }

  legend,
  .size-field > label:first-child {
    display: block;
    margin-block-end: 6px;
    color: var(--ink);
    font-size: 13px;
    font-weight: 660;
    letter-spacing: -0.005em;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-block-start: 6px;
    color: var(--ink);
    font-size: 13px;
    cursor: pointer;
  }

  .choice input {
    accent-color: var(--primary);
  }

  .choice:has(input:disabled) {
    color: var(--muted);
    cursor: default;
  }

  @media (pointer: coarse) {
    .choice {
      min-block-size: 44px;
    }
  }

  select {
    min-block-size: 40px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding-block: 0.45rem;
    padding-inline-start: 12px;
    color: var(--ink);
    font-size: 13.5px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  select:hover {
    border-color: color-mix(in oklab, var(--primary) 45%, var(--line-strong));
  }

  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }

  .label-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-block-start: 14px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-sunken);
    padding: 14px;
  }

  .more {
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .actions {
    margin-block-start: 14px;
  }

  .workshop-label-sheet {
    display: none;
  }

  @media print {
    /* Only the label sheet prints; the app shell stays on screen. */
    :global(body:has(> .workshop-label-sheet) > :not(.workshop-label-sheet)) {
      display: none !important;
    }

    :global(body:has(> .workshop-label-sheet)) {
      background: #fff;
    }

    .workshop-label-sheet {
      display: flex;
      flex-wrap: wrap;
      align-content: flex-start;
      gap: 0;
      background: #fff;
    }
  }
</style>
