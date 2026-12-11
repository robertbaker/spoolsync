<script lang="ts">
  import { DEFAULT_LOW_STOCK_PERCENT, LOW_STOCK_CHOICES, loadLowStockPercent, saveLowStockPercent } from "~/lib/low-stock";
  import { readPreferences, updatePreferences } from "~/lib/preferences";
  import { readDisplaySettings, updateDisplaySettings, type WeightUnit } from "~/lib/units";

  const UNITS: readonly { value: WeightUnit; label: string }[] = [
    { value: "g", label: "Grams (g)" },
    { value: "oz", label: "Ounces (oz)" },
  ];

  let weightUnit = $state<WeightUnit>(readDisplaySettings().weightUnit);
  let autoFetch = $state(readPreferences().autoFetch === true);
  let lowStock = $state(loadLowStockPercent());
  const lowStockChoices = $derived(
    (LOW_STOCK_CHOICES as readonly number[]).includes(lowStock) ? LOW_STOCK_CHOICES : [...LOW_STOCK_CHOICES, lowStock].toSorted((a, b) => a - b),
  );

  function chooseUnit(unit: WeightUnit): void {
    weightUnit = updateDisplaySettings({ weightUnit: unit }).weightUnit;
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
    <h2 id="preferences-title">Preferences</h2>
    <p>Saved in this browser and included in settings exports and backups.</p>
  </div>

  <fieldset class="choice-group">
    <legend>Show weights in</legend>
    <div class="unit-options">
      {#each UNITS as unit (unit.value)}
        <label class="option">
          <input type="radio" name="weight-unit" value={unit.value} checked={weightUnit === unit.value} onchange={() => chooseUnit(unit.value)} />
          {unit.label}
        </label>
      {/each}
    </div>
    <p class="hint">Stored weights stay in grams; only the display changes.</p>
  </fieldset>

  <div class="field">
    <label class="option" for="pref-auto-fetch">
      <input id="pref-auto-fetch" type="checkbox" checked={autoFetch} aria-describedby="pref-auto-fetch-hint" onchange={toggleAutoFetch} />
      Fetch connected services when Load opens
    </label>
    <p class="hint" id="pref-auto-fetch-hint">Spoolman, TigerTag, and other saved connections are read automatically. Files still need to be chosen by hand.</p>
  </div>

  <div class="field">
    <label class="field-label" for="pref-low-stock">Low-stock threshold</label>
    <select id="pref-low-stock" value={String(lowStock)} aria-describedby="pref-low-stock-hint" onchange={chooseLowStock}>
      {#each lowStockChoices as percent (percent)}
        <option value={String(percent)}>{percent}% remaining{percent === DEFAULT_LOW_STOCK_PERCENT ? " (default)" : ""}</option>
      {/each}
    </select>
    <p class="hint" id="pref-low-stock-hint">A spool counts as low once its remaining weight falls to this share of its net weight. Per-material rules can override it.</p>
  </div>
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .choice-group { border: 0; margin: 1.1rem 0 0; min-inline-size: 0; padding: 0; }
  legend, .field-label { display: block; font-size: .84rem; font-weight: 650; margin-block-end: .45rem; padding: 0; }
  .unit-options { display: flex; flex-wrap: wrap; gap: .35rem 1.25rem; }
  .option { align-items: center; cursor: pointer; display: inline-flex; font-size: .86rem; gap: .5rem; min-height: 40px; }
  .option input { block-size: 1.1rem; inline-size: 1.1rem; margin: 0; }
  .field { margin-block-start: 1.1rem; }
  select { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 10px; color: var(--ink); corner-shape: squircle; max-inline-size: 100%; min-height: 42px; padding-inline: .75rem; }
  .hint { color: var(--muted); font-size: .8rem; line-height: 1.5; margin-block-start: .3rem; }
</style>
