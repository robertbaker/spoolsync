<script lang="ts">
  import { tick } from "svelte";
  import { ButtonRoot } from "./starwind-primitives/button";
  import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
  import { loadMatchDecisions } from "~/lib/browser/storage";
  import { LABEL_PRESETS, buildLabel, labelPreset, labelsPerPage, qrPayload } from "~/lib/labels/labels";
  import { smallestVersion } from "~/lib/labels/qr";
  import { loadLowStockPolicy } from "~/lib/low-stock";
  import {
    WORKSHOP_LABEL_SELECTIONS,
    readLabelOptions,
    saveLabelOptions,
    workshopLabelSpools,
    type LabelOptions,
  } from "../lib/workshop-labels";
  import LabelCard from "./LabelCard.svelte";

  let { inventories, chosen }: { inventories: readonly LoadResult[]; chosen: CommonSpool | null } = $props();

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
    spools.some((spool) => smallestVersion(new TextEncoder().encode(qrPayload(spool)).length) === null),
  );
  const sheetLabels = $derived(printing ? spools.map(buildLabel) : []);
  const previewLabels = $derived(spools.slice(0, PREVIEW_COUNT).map(buildLabel));

  function update(patch: Partial<LabelOptions>): void {
    options = { ...options, ...patch };
    saveLabelOptions(options);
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
  <h2 class="section-heading" id="labels-title">Print labels</h2>
  <p class="intro">
    A sheet of spool labels with a color swatch, brand, material, color, weight left, and a QR code
    holding only the service and spool id (for example <code>spoolman:12</code>). Nothing is uploaded.
  </p>

  <div class="label-options">
    <fieldset>
      <legend>Which spools</legend>
      {#each WORKSHOP_LABEL_SELECTIONS as choice (choice.id)}
        <label class="choice">
          <input
            type="radio"
            name="workshop-label-selection"
            value={choice.id}
            checked={options.selection === choice.id}
            disabled={choice.id === "chosen" && !chosen}
            onchange={() => update({ selection: choice.id })}
          />
          {choice.label}
        </label>
      {/each}
    </fieldset>

    <div class="size-field">
      <label for="workshop-label-size">Label size</label>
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
        One label per spool when it is listed in several services
      </label>
    </div>
  </div>

  <p class="summary" role="status">
    {#if spools.length}
      {spools.length} {spools.length === 1 ? "label" : "labels"}, about {pages}
      {pages === 1 ? "A4 or Letter page" : "A4 or Letter pages"} at {preset.widthMm} × {preset.heightMm} mm.
      {#if tooLong}Some ids are too long for a QR code; those labels print without one.{/if}
    {:else if options.selection === "chosen"}
      Choose a spool above to print its label.
    {:else}
      No spools match this selection.
    {/if}
  </p>

  {#if previewLabels.length}
    <div class="label-preview" aria-label="Label preview">
      {#each previewLabels as label (label.payload)}
        <LabelCard {label} {preset} />
      {/each}
      {#if spools.length > PREVIEW_COUNT}
        <p class="more">and {spools.length - PREVIEW_COUNT} more</p>
      {/if}
    </div>
  {/if}

  <div class="button-row actions">
    <ButtonRoot class="button" disabled={!spools.length} onclick={printSheet}>Print labels</ButtonRoot>
  </div>
</section>

{#if printing}
  <section
    class="workshop-label-sheet"
    aria-label="Spool labels"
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
    border-radius: 14px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 20px;
  }

  .intro,
  .summary,
  .more {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.5;
  }

  .summary {
    margin-block-start: 14px;
    color: var(--ink);
  }

  .label-options {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 32px;
    margin-block-start: 14px;
  }

  fieldset {
    margin: 0;
    border: 0;
    padding: 0;
  }

  legend,
  .size-field > label:first-child {
    display: block;
    margin-block-end: 6px;
    font-size: 13.5px;
    font-weight: 650;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-block-start: 6px;
    font-size: 13.5px;
  }

  .choice input {
    accent-color: var(--primary);
  }

  .choice:has(input:disabled) {
    color: var(--muted);
  }

  select {
    min-block-size: 40px;
    border: 1px solid var(--line-strong);
    border-radius: 9px;
    background: var(--paper);
    padding: 0 10px;
    color: var(--ink);
  }

  .label-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-block-start: 12px;
  }

  .actions {
    margin-block-start: 16px;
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
