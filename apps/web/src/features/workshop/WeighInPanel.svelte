<script lang="ts">
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { stageWeighIn, type WeighInTarget } from "@spoolsync/core/workflow";
  import { formatWeight, readDisplaySettings } from "@spoolsync/web-shared/features/units/units";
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
  } from "@spoolsync/web-shared/features/weigh-in/saved-tares";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { weightInputValue } from "./weight-input";

  let { session, target }: { session: SyncSession; target: WeighInTarget } = $props();

  const unit = readDisplaySettings().weightUnit;

  let tares = $state.raw(readTares());
  // svelte-ignore state_referenced_locally
  const brand = target.spool.vendor?.trim() || null;
  const brandLabel = $derived(brand ?? tr("app.weigh.noBrand"));
  const suggestion = $derived(
    resolveTare({ vendor: brand, recorded: target.recordedEmpty, saved: tares }),
  );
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
  const matchesSuggestion = $derived(
    typeof empty === "number" &&
      !!suggestion &&
      (tare.trim() === weightInputValue(suggestion.grams, unit) ||
        Math.abs(suggestion.grams - empty) < 0.05),
  );
  const tareOrigin = $derived(
    typeof empty !== "number"
      ? tr("app.weigh.enterEmpty")
      : matchesSuggestion && suggestion
        ? suggestion.origin === "brand"
          ? tr("app.weigh.from.brand", { brand: knownTare(brand)?.brand ?? brand ?? "" })
          : tr(`app.weigh.from.${suggestion.origin}`)
        : tr("app.weigh.own"),
  );
  const tareHint = $derived(knownTare(brand) && !target.recordedEmpty ? tr("app.weigh.vary") : "");
  const canRemember = $derived(
    typeof empty === "number" &&
      empty > 0 &&
      !(suggestion?.origin === "custom" && matchesSuggestion),
  );
  const hasSaved = $derived(Object.hasOwn(tares, brandKey(brand) || NO_BRAND_KEY));

  const resultText = $derived.by(() => {
    if (invalid) return tr("app.weigh.invalid");
    if (!calculation) return "";
    if (!calculation.ok) {
      if (!gross.trim()) return "";
      if (scale === null) return tr("app.weigh.err.gross");
      return empty === null ? tr("app.weigh.enterEmpty") : tr("app.weigh.err.lower");
    }
    const current = target.spool.remainingWeight;
    const parts = [tr("app.weigh.left", { weight: formatWeight(calculation.remaining, unit) })];
    if (calculation.percent !== null)
      parts.push(
        tr("app.weigh.percentOf", {
          percent: calculation.percent,
          weight: formatWeight(target.initial, unit),
        }),
      );
    let text = `${parts.join(" · ")}.`;
    if (calculation.delta !== null && current !== null)
      text +=
        " " +
        (calculation.delta === 0
          ? tr("app.weigh.matches", { weight: formatWeight(current, unit) })
          : tr(calculation.delta < 0 ? "app.weigh.less" : "app.weigh.more", {
              change: formatWeight(Math.abs(calculation.delta), unit),
              weight: formatWeight(current, unit),
            }));
    if (calculation.overFull) text += ` ${tr("app.weigh.overFull")}`;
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
      notice = tr("app.weigh.saveFailed");
      return;
    }
    tares = readTares();
    notice = tr("app.weigh.saved", { weight: formatWeight(empty, unit), brand: brandLabel });
  }

  function forget(): void {
    forgetTare(brand);
    tares = readTares();
    tare = suggestion ? weightInputValue(suggestion.grams, unit) : "";
    notice = tr("app.weigh.forgot", { brand: brandLabel });
    edited();
  }

  function stage(): void {
    if (remaining === null) return;
    if (!stageWeighIn(session, target, remaining)) {
      outcome = tr("app.weigh.stageFailed");
      staged = false;
      return;
    }
    outcome = tr("app.weigh.staged", { weight: formatWeight(remaining, unit) });
    staged = true;
  }
</script>

<section class="workshop-card" aria-labelledby="weigh-in-title">
  <h2 class="section-heading" id="weigh-in-title">{tr("app.weigh.title")}</h2>
  <p class="intro">
    {tr(unit === "oz" ? "app.weigh.intro.oz" : "app.weigh.intro.g")}
  </p>

  <div class="fields">
    <label>
      {tr("app.weigh.scale")}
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
      {tr("app.weigh.empty")}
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
  <p class={["result", resultTone]} id="weigh-in-result" role="status" aria-live="polite">
    {resultText}
  </p>
  <div class="button-row small">
    <ButtonRoot class="button secondary" disabled={!canRemember} onclick={remember}>
      {tr("app.weigh.remember", { brand: brandLabel })}
    </ButtonRoot>
    {#if hasSaved}
      <ButtonRoot class="button secondary" onclick={forget}>{tr("app.weigh.forget")}</ButtonRoot>
    {/if}
  </div>
  <p class="note" role="status" aria-live="polite">{notice}</p>

  <div class="button-row">
    <ButtonRoot
      class="button"
      disabled={remaining === null || !target.canStage || !target.groupId}
      onclick={stage}
    >
      {tr("app.weigh.stage")}
    </ButtonRoot>
    {#if !target.canStage}
      <span class="note">{tr("app.weigh.cannotStage")}</span>
    {/if}
  </div>
  <p class="outcome" role="status" aria-live="polite">
    {outcome}
    {#if staged}
      <a href={`#/review?spool=${encodeURIComponent(target.key)}`}>{tr("app.weigh.review")}</a>.
    {/if}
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
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr));
    gap: 14px 20px;
    max-inline-size: 26rem;
    margin-block-start: 14px;
  }

  .fields label {
    display: grid;
    gap: 6px;
    font-size: 13.5px;
    font-weight: 650;
  }

  .fields input {
    inline-size: 100%;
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

  @media (pointer: coarse) {
    .button-row.small :global(.button) {
      min-block-size: 44px;
    }
  }

  .result {
    min-block-size: 1.5em;
    margin: 14px 0 0;
    font-size: 14px;
    line-height: 1.5;
  }

  .result:empty {
    margin: 0;
    min-block-size: 0;
  }

  .result:not(:empty) {
    border: 1px solid var(--line);
    border-inline-start-width: 3px;
    border-radius: 10px;
    background: var(--accent-soft);
    padding: 10px 12px;
  }

  .result.ok {
    border-inline-start-color: var(--primary);
  }

  .result.warning {
    border-inline-start-color: var(--warning);
  }

  .result.error {
    border-inline-start-color: var(--danger);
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

  .outcome a:hover {
    text-decoration-thickness: 2px;
  }
</style>
