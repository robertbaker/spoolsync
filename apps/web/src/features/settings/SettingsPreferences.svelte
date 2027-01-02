<script lang="ts">
  import {
    CURRENCIES,
    readDisplaySettings,
    updateDisplaySettings,
    type CurrencyCode,
    type WeightUnit,
  } from "@spoolsync/web-shared/features/units/units";
  import { LOCALE_NAMES, LOCALES, setLocale, type Locale } from "@spoolsync/web-shared/i18n";

  import { currentLocale, tr } from "../../i18n";
  import {
    DEFAULT_LOW_STOCK_PERCENT,
    LOW_STOCK_CHOICES,
    loadLowStockPercent,
    saveLowStockPercent,
  } from "../inventory/low-stock-storage";
  import { readPreferences, updatePreferences } from "./preferences";

  const UNITS = ["g", "oz"] as const satisfies readonly WeightUnit[];

  let weightUnit = $state<WeightUnit>(readDisplaySettings().weightUnit);
  let currency = $state<CurrencyCode>(readDisplaySettings().currency);
  let autoFetch = $state(readPreferences().autoFetch === true);
  let lowStock = $state(loadLowStockPercent());
  const lowStockChoices = $derived(
    (LOW_STOCK_CHOICES as readonly number[]).includes(lowStock)
      ? LOW_STOCK_CHOICES
      : [...LOW_STOCK_CHOICES, lowStock].toSorted((a, b) => a - b),
  );

  function chooseLanguage(event: Event): void {
    setLocale((event.currentTarget as HTMLSelectElement).value as Locale);
  }

  function chooseUnit(unit: WeightUnit): void {
    weightUnit = updateDisplaySettings({ weightUnit: unit }).weightUnit;
  }

  function chooseCurrency(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value as CurrencyCode;
    currency = updateDisplaySettings({ currency: value }).currency;
  }

  function toggleAutoFetch(event: Event): void {
    autoFetch = (event.currentTarget as HTMLInputElement).checked;
    updatePreferences({ autoFetch: autoFetch || undefined });
  }

  function chooseLowStock(event: Event): void {
    const percent = Number((event.currentTarget as HTMLSelectElement).value);
    saveLowStockPercent(percent);
    lowStock = loadLowStockPercent();
  }
</script>

<section class="settings-section" aria-labelledby="preferences-title">
  <div class="section-intro">
    <h2 id="preferences-title">{tr("app.prefs.title")}</h2>
    <p>{tr("app.prefs.intro")}</p>
  </div>

  <div class="field">
    <label class="field-label" for="pref-language">{tr("lang.label")}</label>
    <select
      id="pref-language"
      value={currentLocale()}
      aria-describedby="pref-language-hint"
      onchange={chooseLanguage}
    >
      {#each LOCALES as locale (locale)}
        <option value={locale} lang={locale}>{LOCALE_NAMES[locale]}</option>
      {/each}
    </select>
    <p class="hint" id="pref-language-hint">{tr("app.prefs.languageHint")}</p>
  </div>

  <fieldset class="choice-group">
    <legend>{tr("app.prefs.weights")}</legend>
    <div class="unit-options">
      {#each UNITS as unit (unit)}
        <label class="option">
          <input
            type="radio"
            name="weight-unit"
            value={unit}
            checked={weightUnit === unit}
            onchange={() => chooseUnit(unit)}
          />
          {tr(`display.unit.${unit}`)}
        </label>
      {/each}
    </div>
    <p class="hint">{tr("app.prefs.weightsHint")}</p>
  </fieldset>

  <div class="field">
    <label class="field-label" for="pref-currency">{tr("display.currency")}</label>
    <select
      id="pref-currency"
      value={currency}
      aria-describedby="pref-currency-hint"
      onchange={chooseCurrency}
    >
      {#each CURRENCIES as code (code)}
        <option value={code}>{code || tr("display.currency.none")}</option>
      {/each}
    </select>
    <p class="hint" id="pref-currency-hint">{tr("display.currency.hint")}</p>
  </div>

  <div class="field">
    <label class="option" for="pref-auto-fetch">
      <input
        id="pref-auto-fetch"
        type="checkbox"
        checked={autoFetch}
        aria-describedby="pref-auto-fetch-hint"
        onchange={toggleAutoFetch}
      />
      {tr("app.prefs.autoFetch")}
    </label>
    <p class="hint" id="pref-auto-fetch-hint">{tr("app.prefs.autoFetchHint")}</p>
  </div>

  <div class="field">
    <label class="field-label" for="pref-low-stock">{tr("app.prefs.lowStock")}</label>
    <select
      id="pref-low-stock"
      value={String(lowStock)}
      aria-describedby="pref-low-stock-hint"
      onchange={chooseLowStock}
    >
      {#each lowStockChoices as percent (percent)}
        <option value={String(percent)}>
          {tr(
            percent === DEFAULT_LOW_STOCK_PERCENT
              ? "app.prefs.lowStockDefault"
              : "app.prefs.lowStockChoice",
            { percent },
          )}
        </option>
      {/each}
    </select>
    <p class="hint" id="pref-low-stock-hint">{tr("app.prefs.lowStockHint")}</p>
  </div>
</section>

<style>
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 680;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  .settings-section {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    padding: clamp(1.1rem, 2.4vw, 1.5rem);
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.55;
    margin-block-start: 0.35rem;
    text-wrap: pretty;
  }
  .choice-group {
    border: 0;
    border-block-start: 1px solid var(--line);
    margin: 1.1rem 0 0;
    min-inline-size: 0;
    padding: 1.1rem 0 0;
  }
  legend,
  .field-label {
    display: block;
    font-size: 0.84rem;
    font-weight: 650;
    margin-block-end: 0.45rem;
    padding: 0;
  }
  .unit-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 1.25rem;
  }
  .option {
    align-items: center;
    cursor: pointer;
    display: inline-flex;
    font-size: 0.86rem;
    font-weight: 540;
    gap: 0.55rem;
    min-height: 40px;
  }
  .option input {
    accent-color: var(--primary);
    block-size: 1.1rem;
    inline-size: 1.1rem;
    margin: 0;
  }
  .field {
    border-block-start: 1px solid var(--line);
    margin-block-start: 1.1rem;
    padding-block-start: 1.1rem;
  }
  select {
    background: var(--surface-subtle);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    color: var(--ink);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    inline-size: min(100%, 20rem);
    line-height: 1.35;
    min-height: 40px;
    padding-block: 0.5rem;
    padding-inline-start: 0.8rem;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  select:hover {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line-strong));
  }
  select:focus-visible {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
    outline: none;
  }
  .option input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .hint {
    max-inline-size: 62ch;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 0.35rem;
  }
</style>
