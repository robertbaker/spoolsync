<script lang="ts">
  import { formatWeight, readDisplaySettings } from "~/lib/units";
  import { ButtonRoot } from "./starwind-primitives/button";
  import {
    NO_BRAND_KEY,
    brandKey,
    forgetTare,
    knownTare,
    parseScaleInput,
    readTares,
    resolveTare,
    saveTare,
    weighIn,
  } from "~/lib/weigh-in";
  import type { SyncSession } from "~/scripts/sync/session";
  import { stageWeighIn, weightInputValue, type WeighInTarget } from "../lib/workshop-weigh-in";

  let { session, target }: { session: SyncSession; target: WeighInTarget } = $props();

  const unit = readDisplaySettings().weightUnit;
  const unitName = unit === "oz" ? "ounces" : "grams";

  let tares = $state.raw(readTares());
  // svelte-ignore state_referenced_locally
  const brand = target.spool.vendor?.trim() || null;
  const brandLabel = brand ?? "spools without a brand";
  const suggestion = $derived(resolveTare({ vendor: brand, recorded: target.recordedEmpty, saved: tares }));
  let gross = $state("");
  // svelte-ignore state_referenced_locally
  let tare = $state(suggestion ? weightInputValue(suggestion.grams, unit) : "");
  let outcome = $state("");
  let staged = $state(false);
  let notice = $state("");

  const scale = $derived(parseScaleInput(gross, unit));
  const empty = $derived(parseScaleInput(tare, unit));
  const invalid = $derived(scale === "invalid" || empty === "invalid");
  const calculation = $derived(
    invalid
      ? null
      : weighIn({
          gross: scale as number | null,
          tare: empty as number | null,
          initial: target.initial,
          current: target.spool.remainingWeight,
        }),
  );
  const remaining = $derived(calculation?.ok ? calculation.remaining : null);
  const tareOrigin = $derived(
    typeof empty !== "number"
      ? "Enter the weight of the empty spool."
      : suggestion && Math.abs(suggestion.grams - empty) < 0.05
        ? `From ${suggestion.source}.`
        : "Your own value.",
  );
  const tareHint = $derived(
    knownTare(brand) && !target.recordedEmpty
      ? "Typical spools vary, so weigh your own empty spool for the best result."
      : "",
  );
  const canRemember = $derived(
    typeof empty === "number" &&
      empty > 0 &&
      !(suggestion?.origin === "custom" && Math.abs(suggestion.grams - empty) < 0.05),
  );
  const hasSaved = $derived(Object.hasOwn(tares, brandKey(brand) || NO_BRAND_KEY));

  const resultText = $derived.by(() => {
    if (invalid) return "Enter weights as plain numbers, from 0 up.";
    if (!calculation) return "";
    if (!calculation.ok) return gross.trim() ? calculation.error : "";
    const current = target.spool.remainingWeight;
    const parts = [`${formatWeight(calculation.remaining, unit)} of filament left`];
    if (calculation.percent !== null) parts.push(`${calculation.percent}% of ${formatWeight(target.initial, unit)}`);
    let text = `${parts.join(" · ")}.`;
    if (calculation.delta !== null && current !== null)
      text +=
        calculation.delta === 0
          ? ` Matches what is recorded (${formatWeight(current, unit)}).`
          : ` That is ${formatWeight(Math.abs(calculation.delta), unit)} ${calculation.delta < 0 ? "less" : "more"} than the recorded ${formatWeight(current, unit)}.`;
    if (calculation.overFull) text += " This is above the full weight, so check the empty spool weight.";
    return text;
  });
  const resultTone = $derived(
    invalid || (calculation && !calculation.ok && gross.trim())
      ? "error"
      : calculation?.ok && calculation.overFull
        ? "warning"
        : calculation?.ok
          ? "ok"
          : "",
  );

  function edited(): void {
    outcome = "";
    staged = false;
  }

  function remember(): void {
    if (typeof empty !== "number" || !saveTare(brand, empty)) {
      notice = "Could not save the empty spool weight in this browser.";
      return;
    }
    tares = readTares();
    notice = `Saved ${formatWeight(empty, unit)} as the empty spool for ${brandLabel}.`;
  }

  function forget(): void {
    forgetTare(brand);
    tares = readTares();
    tare = suggestion ? weightInputValue(suggestion.grams, unit) : "";
    notice = `Forgot the saved empty spool for ${brandLabel}.`;
    edited();
  }

  function stage(): void {
    if (remaining === null) return;
    if (!stageWeighIn(session, target, remaining)) {
      outcome = "This weight is already staged, or it could not be staged.";
      staged = false;
      return;
    }
    outcome = `Staged ${formatWeight(remaining, unit)} as the remaining weight.`;
    staged = true;
  }
</script>

<section class="workshop-card" aria-labelledby="weigh-in-title">
  <h2 class="section-heading" id="weigh-in-title">Weigh in</h2>
  <p class="intro">
    Put the spool on a scale and enter the reading in {unitName}. The empty spool is subtracted for you,
    and the result can be staged as an edit you review in Sync.
  </p>

  <div class="fields">
    <label>
      Scale reading
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="next"
        bind:value={gross}
        oninput={edited}
        aria-invalid={scale === "invalid"}
        aria-describedby="weigh-in-result"
      />
    </label>
    <label>
      Empty spool
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="done"
        bind:value={tare}
        oninput={edited}
        aria-invalid={empty === "invalid"}
        aria-describedby="weigh-in-tare-note"
      />
    </label>
  </div>
  <p class="note" id="weigh-in-tare-note">{tareOrigin} {tareHint}</p>
  <div class="button-row small">
    <ButtonRoot class="button secondary" disabled={!canRemember} onclick={remember}>Remember for {brandLabel}</ButtonRoot>
    {#if hasSaved}
      <ButtonRoot class="button secondary" onclick={forget}>Forget saved</ButtonRoot>
    {/if}
  </div>
  <p class="note" role="status" aria-live="polite">{notice}</p>

  <p class={["result", resultTone]} id="weigh-in-result" role="status" aria-live="polite">{resultText}</p>

  <div class="button-row">
    <ButtonRoot class="button" disabled={remaining === null || !target.canStage || !target.groupId} onclick={stage}>
      Stage as edit for Sync
    </ButtonRoot>
    {#if !target.canStage}
      <span class="note">None of this spool's services can take a weight change from SpoolSync, so this is for reference.</span>
    {/if}
  </div>
  <p class="outcome" role="status" aria-live="polite">
    {outcome}
    {#if staged}<a href={`#/review?spool=${encodeURIComponent(target.key)}`}>Review it in Sync</a>.{/if}
  </p>
</section>

<style>
  .workshop-card {
    border: 1px solid var(--line);
    border-radius: 14px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 20px;
  }

  .intro,
  .note {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }

  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 20px;
    margin-block-start: 14px;
  }

  .fields label {
    display: grid;
    gap: 6px;
    font-size: 13.5px;
    font-weight: 650;
  }

  .fields input {
    inline-size: 9rem;
    min-block-size: 42px;
    border: 1px solid var(--line-strong);
    border-radius: 9px;
    background: var(--paper);
    padding: 0 12px;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .fields input[aria-invalid="true"] {
    border-color: var(--danger);
  }

  .button-row {
    margin-block-start: 12px;
  }

  .button-row.small :global(.button) {
    min-block-size: 36px;
    font-size: 12.5px;
  }

  .result {
    min-block-size: 1.5em;
    margin: 14px 0 0;
    font-size: 14px;
  }

  .result.ok {
    font-weight: 650;
  }

  .result.warning {
    color: var(--warning);
    font-weight: 650;
  }

  .result.error {
    color: var(--danger);
  }

  .outcome {
    min-block-size: 1.5em;
    margin: 8px 0 0;
    font-size: 13px;
  }

  .outcome a {
    color: var(--accent-text);
    font-weight: 650;
  }
</style>
