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
          <input
            type="radio"
            name="app-theme"
            value={mode}
            checked={theme === mode}
            onchange={() => chooseTheme(mode)}
          />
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
          <input
            type="radio"
            name="app-palette"
            value={option.id}
            checked={palette === option.id}
            onchange={() => choosePalette(option.id)}
          />
          <span class="dot" style:background={option.swatch} aria-hidden="true"></span>
          <span class="swatch-label">{tr(`app.palette.${option.id}`)}</span>
        </label>
      {/each}
    </div>
  </fieldset>
  <p class="settings-status" role="status">{status}</p>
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
    margin: 1.15rem 0 0;
    min-inline-size: 0;
    padding: 0;
  }
  legend {
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    margin-block-end: 0.55rem;
    padding: 0;
    text-transform: uppercase;
  }
  .segmented {
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    display: inline-flex;
    flex-wrap: wrap;
    gap: 3px;
    padding: 3px;
  }
  .segment {
    cursor: pointer;
    display: inline-flex;
    position: relative;
  }
  .segment input,
  .swatch input {
    cursor: pointer;
    inset: 0;
    margin: 0;
    opacity: 0;
    position: absolute;
    z-index: 1;
  }
  .segment span {
    align-items: center;
    border-radius: calc(var(--radius-md) - 3px);
    corner-shape: squircle;
    color: var(--muted);
    display: inline-flex;
    font-size: 0.82rem;
    font-weight: 620;
    min-height: 36px;
    padding-inline: 1rem;
    transition:
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  .segment:not(:has(input:checked)):hover span {
    color: var(--ink);
  }
  .segment:has(input:checked) span {
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    color: var(--ink);
  }
  .segment:has(input:focus-visible),
  .swatch:has(input:focus-visible) {
    box-shadow: 0 0 0 3px var(--ring);
    outline: none;
    z-index: 1;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    flex-wrap: balance;
    gap: 0.55rem;
  }
  .swatch {
    align-items: center;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    display: inline-flex;
    gap: 0.55rem;
    min-height: 44px;
    padding: 0.4rem 0.85rem 0.4rem 0.5rem;
    position: relative;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  .swatch:not(:has(input:checked)):hover {
    background: var(--paper);
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .swatch:has(input:checked) {
    background: var(--accent-soft);
    border-color: var(--primary);
    box-shadow:
      0 0 0 2px var(--ring),
      var(--shadow-xs);
  }
  .dot {
    block-size: 1.45rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px oklch(0 0 0 / 16%);
    flex: none;
    inline-size: 1.45rem;
    transition: box-shadow 140ms var(--ease-out);
  }
  .swatch:has(input:checked) .dot {
    box-shadow:
      0 0 0 2px var(--paper),
      0 0 0 4px var(--primary);
  }
  .swatch-label {
    font-size: 0.82rem;
    font-weight: 620;
  }
  .settings-status {
    color: var(--danger);
    font-size: 0.8rem;
    margin-block-start: 0.6rem;
    min-height: 1.1em;
  }
  .settings-status:empty {
    display: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .segment:active span,
    .swatch:active {
      scale: 0.97;
    }
  }
  @media (forced-colors: active) {
    .segment:has(input:checked),
    .swatch:has(input:checked) {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
