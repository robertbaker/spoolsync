<script lang="ts">
  import { onMount } from "svelte";
  import { tr } from "../../i18n";
  import {
    APPEARANCE_CHANGED_EVENT,
    PALETTES,
    THEME_MODES,
    applyPaletteChoice,
    applyTheme,
    readPaletteChoice,
    readTheme,
    savePaletteChoice,
    saveTheme,
    type PaletteId,
    type ThemeMode,
  } from "./theme-settings";

  let theme = $state<ThemeMode>(readTheme());
  let palette = $state<PaletteId>(readPaletteChoice());
  let status = $state("");

  onMount(() => {
    const sync = (): void => {
      theme = readTheme();
      palette = readPaletteChoice();
    };
    window.addEventListener(APPEARANCE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_CHANGED_EVENT, sync);
  });

  function chooseTheme(mode: ThemeMode): void {
    theme = mode;
    applyTheme(mode, document.documentElement);
    status = saveTheme(mode) ? "" : tr("app.theme.blocked");
    window.dispatchEvent(new Event(APPEARANCE_CHANGED_EVENT));
  }

  function choosePalette(id: PaletteId): void {
    palette = id;
    applyPaletteChoice(id, document.documentElement);
    status = savePaletteChoice(id) ? "" : tr("app.theme.blocked");
    window.dispatchEvent(new Event(APPEARANCE_CHANGED_EVENT));
  }
</script>

<section class="settings-section" aria-labelledby="appearance-title">
  <div class="section-intro">
    <h2 id="appearance-title">{tr("app.theme.title")}</h2>
    <p>{tr("app.theme.hint")}</p>
  </div>

  <fieldset class="choice-group">
    <legend>{tr("app.theme.theme")}</legend>
    <div class="segmented">
      {#each THEME_MODES as mode (mode)}
        <label class="segment">
          <input type="radio" name="app-theme" value={mode} checked={theme === mode} onchange={() => chooseTheme(mode)} />
          <span>{tr(`app.theme.mode.${mode}`)}</span>
        </label>
      {/each}
    </div>
  </fieldset>

  <fieldset class="choice-group">
    <legend>{tr("app.theme.accent")}</legend>
    <div class="swatches">
      {#each PALETTES as option (option.id)}
        <label class="swatch" title={tr(`app.palette.${option.id}`)}>
          <input type="radio" name="app-palette" value={option.id} checked={palette === option.id} onchange={() => choosePalette(option.id)} />
          <span class="dot" style:background={option.swatch} aria-hidden="true"></span>
          <span class="swatch-label">{tr(`app.palette.${option.id}`)}</span>
        </label>
      {/each}
    </div>
  </fieldset>
  <p class="settings-status" role="status">{status}</p>
</section>

<style>
  h2, p { margin: 0; }
  h2 { font-size: 1.08rem; font-weight: 650; letter-spacing: -.02em; }
  .settings-section { border-block-start: 1px solid var(--line); padding-block: 1.5rem; }
  .section-intro p { color: var(--muted); font-size: .92rem; line-height: 1.55; margin-block-start: .55rem; }
  .choice-group { border: 0; margin: 1.1rem 0 0; min-inline-size: 0; padding: 0; }
  legend { font-size: .84rem; font-weight: 650; margin-block-end: .5rem; padding: 0; }
  .segmented { border: 1px solid var(--line-strong); border-radius: 10px; corner-shape: squircle; display: inline-flex; flex-wrap: wrap; overflow: clip; }
  .segment { cursor: pointer; display: inline-flex; position: relative; }
  .segment + .segment { border-inline-start: 1px solid var(--line); }
  .segment input, .swatch input { inset: 0; margin: 0; opacity: 0; position: absolute; cursor: pointer; z-index: 1; }
  .segment span { align-items: center; display: inline-flex; font-size: .84rem; font-weight: 600; min-height: 40px; padding-inline: .95rem; }
  .segment:not(:has(input:checked)):hover span { background: var(--secondary); }
  .segment:has(input:checked) span { background: var(--accent-soft); color: var(--accent-text); }
  .segment:has(input:focus-visible), .swatch:has(input:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; z-index: 1; }
  .swatches { display: flex; flex-wrap: wrap; flex-wrap: balance; gap: .5rem; }
  .swatch { align-items: center; border: 1px solid var(--line); border-radius: 999px; cursor: pointer; display: inline-flex; gap: .45rem; min-height: 40px; padding: .3rem .8rem .3rem .4rem; position: relative; transition: background-color 120ms, border-color 120ms, scale 150ms ease-out; }
  .swatch:not(:has(input:checked)):hover { background: var(--secondary); border-color: var(--line-strong); }
  .swatch:has(input:checked) { background: var(--accent-soft); border-color: var(--primary); }
  .dot { block-size: 1.5rem; border-radius: 50%; box-shadow: inset 0 0 0 1px oklch(0 0 0 / 15%); inline-size: 1.5rem; }
  .swatch:has(input:checked) .dot { box-shadow: 0 0 0 2px var(--paper), 0 0 0 4px var(--primary); }
  .swatch-label { font-size: .82rem; font-weight: 600; }
  .settings-status { color: var(--danger); font-size: .8rem; margin-block-start: .75rem; min-height: 1.2em; }
  @media (prefers-reduced-motion: no-preference) {
    .segment:active span,
    .swatch:active { scale: 0.97; }
  }
  @media (forced-colors: active) {
    .segment:has(input:checked),
    .swatch:has(input:checked) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
</style>
