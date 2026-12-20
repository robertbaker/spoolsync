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
  } from "../settings/theme-settings";

  const modeIcons: Record<ThemeMode, string> = {
    system: "M3 5h18v11H3zM8 20h8M12 16v4",
    light: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    dark: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  };

  let theme = $state<ThemeMode>(readTheme());
  let palette = $state<PaletteId>(readPaletteChoice());

  function sync(): void {
    theme = readTheme();
    palette = readPaletteChoice();
  }

  onMount(() => {
    window.addEventListener(APPEARANCE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_CHANGED_EVENT, sync);
  });

  function chooseTheme(mode: ThemeMode): void {
    theme = mode;
    applyTheme(mode, document.documentElement);
    saveTheme(mode);
    window.dispatchEvent(new Event(APPEARANCE_CHANGED_EVENT));
  }

  function choosePalette(id: PaletteId): void {
    palette = id;
    applyPaletteChoice(id, document.documentElement);
    savePaletteChoice(id);
    window.dispatchEvent(new Event(APPEARANCE_CHANGED_EVENT));
  }
</script>

<div class="rail-appearance">
  <div class="modes" role="radiogroup" aria-label={tr("app.theme.theme")}>
    {#each THEME_MODES as mode (mode)}
      <label class="mode" title={tr(`app.theme.mode.${mode}`)}>
        <input type="radio" name="rail-theme" value={mode} checked={theme === mode} onchange={() => chooseTheme(mode)} />
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={modeIcons[mode]} /></svg>
        <span class="visually-hidden">{tr(`app.theme.mode.${mode}`)}</span>
      </label>
    {/each}
  </div>
  <div class="swatches" role="radiogroup" aria-label={tr("app.theme.accent")}>
    {#each PALETTES as option (option.id)}
      <label class="swatch" title={tr(`app.palette.${option.id}`)}>
        <input type="radio" name="rail-palette" value={option.id} checked={palette === option.id} onchange={() => choosePalette(option.id)} />
        <span class="dot" style:background={option.swatch} aria-hidden="true"></span>
        <span class="visually-hidden">{tr(`app.palette.${option.id}`)}</span>
      </label>
    {/each}
  </div>
</div>

<style>
  .rail-appearance { display: grid; gap: 0.5rem; padding: 0.25rem 0.5rem 0.5rem; }
  .modes { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--line-strong); border-radius: 10px; corner-shape: squircle; overflow: clip; }
  .mode, .swatch { cursor: pointer; display: inline-flex; align-items: center; justify-content: center; position: relative; }
  .mode { min-block-size: 32px; color: var(--muted); transition: background-color 120ms, color 120ms, scale 150ms ease-out; }
  .mode + .mode { border-inline-start: 1px solid var(--line); }
  .mode:not(:has(input:checked)):hover { background: var(--secondary); color: var(--ink); }
  .mode:has(input:checked) { background: var(--accent-soft); color: var(--accent-text); }
  .mode input, .swatch input { inset: 0; margin: 0; opacity: 0; position: absolute; cursor: pointer; z-index: 1; }
  .mode:has(input:focus-visible), .swatch:has(input:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  .swatches { display: flex; flex-wrap: wrap; gap: 0.25rem; }
  .swatch { inline-size: 24px; block-size: 24px; border-radius: 9999px; transition: scale 150ms ease-out; }
  .swatch:not(:has(input:checked)):hover { background: var(--secondary); }
  .dot { inline-size: 16px; block-size: 16px; border-radius: 9999px; }
  .swatch:has(input:checked) { box-shadow: 0 0 0 2px var(--paper), 0 0 0 4px var(--primary); }
  @media (prefers-reduced-motion: no-preference) {
    .mode:active,
    .swatch:active { scale: 0.95; }
  }
  @media (forced-colors: active) {
    .mode:has(input:checked),
    .swatch:has(input:checked) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
</style>
