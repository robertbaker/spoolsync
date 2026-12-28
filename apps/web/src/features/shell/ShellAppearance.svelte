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
    light:
      "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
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
        <input
          type="radio"
          name="rail-theme"
          value={mode}
          checked={theme === mode}
          onchange={() => chooseTheme(mode)}
        />
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d={modeIcons[mode]} />
        </svg>
        <span class="visually-hidden">{tr(`app.theme.mode.${mode}`)}</span>
      </label>
    {/each}
  </div>
  <div class="swatches" role="radiogroup" aria-label={tr("app.theme.accent")}>
    {#each PALETTES as option (option.id)}
      <label class="swatch" title={tr(`app.palette.${option.id}`)}>
        <input
          type="radio"
          name="rail-palette"
          value={option.id}
          checked={palette === option.id}
          onchange={() => choosePalette(option.id)}
        />
        <span class="dot" style:background={option.swatch} aria-hidden="true"></span>
        <span class="visually-hidden">{tr(`app.palette.${option.id}`)}</span>
      </label>
    {/each}
  </div>
</div>

<style>
  .rail-appearance {
    display: grid;
    gap: 0.55rem;
    padding: 0.3rem 0.5rem 0.55rem;
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-sunken);
    padding: 2px;
  }

  .mode,
  .swatch {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .mode {
    min-block-size: 30px;
    border: 1px solid transparent;
    border-radius: calc(var(--radius-md) - 2px);
    corner-shape: squircle;
    color: var(--muted);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }

  .mode:not(:has(input:checked)):hover {
    background: color-mix(in oklab, var(--secondary) 75%, transparent);
    color: var(--ink);
  }

  .mode:has(input:checked) {
    border-color: var(--line);
    background: var(--surface-elevated);
    color: var(--accent-text);
    box-shadow: var(--shadow-xs);
  }

  .mode input,
  .swatch input {
    position: absolute;
    inset: 0;
    z-index: 1;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .mode:has(input:focus-visible),
  .swatch:has(input:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .swatch {
    inline-size: 24px;
    block-size: 24px;
    border-radius: 9999px;
    transition:
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }

  .swatch:not(:has(input:checked)):hover {
    background: var(--secondary);
  }

  .dot {
    inline-size: 16px;
    block-size: 16px;
    border-radius: 9999px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink) 12%, transparent);
  }

  .swatch:has(input:checked) {
    box-shadow:
      0 0 0 2px var(--paper),
      0 0 0 4px var(--primary),
      var(--shadow-xs);
  }

  @media (prefers-reduced-motion: no-preference) {
    .mode:active,
    .swatch:active {
      scale: 0.94;
    }
  }

  @media (forced-colors: active) {
    .mode:has(input:checked),
    .swatch:has(input:checked) {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
