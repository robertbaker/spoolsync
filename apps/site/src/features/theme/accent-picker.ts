import {
  PALETTES,
  applyPalette,
  isPaletteId,
  readPalette,
  type PaletteId,
} from "@spoolsync/web-shared/features/theme/accent-palettes";

const ARROW_STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * Wires the header's accent-color pickers (one per header copy): choosing a swatch applies and
 * remembers it at once, and every picker follows. The brand mark and every accent follow
 * `--primary`.
 */
export function wirePalettePicker(): void {
  const pickers = [...document.querySelectorAll<HTMLElement>("[data-accent-picker]")];
  if (pickers.length === 0) return;

  const reflect = (id: PaletteId) => {
    const label = PALETTES.find((palette) => palette.id === id)?.label ?? "";
    for (const picker of pickers) {
      for (const swatch of picker.querySelectorAll<HTMLButtonElement>("[data-palette-id]")) {
        const on = swatch.dataset["paletteId"] === id;
        swatch.setAttribute("aria-checked", String(on));
        swatch.tabIndex = on ? 0 : -1;
      }
      const trigger = picker.querySelector<HTMLButtonElement>("[data-accent-trigger]");
      if (trigger) trigger.title = `Accent color: ${label}`;
    }
  };

  const choose = (id: PaletteId) => {
    applyPalette(id);
    reflect(id);
  };

  reflect(readPalette());
  pickers.forEach((picker, index) => {
    const trigger = picker.querySelector<HTMLButtonElement>("[data-accent-trigger]");
    const panel = picker.querySelector<HTMLElement>("[data-accent-panel]");
    if (!trigger || !panel) return;

    const panelId = panel.id || `accent-picker-panel-${index + 1}`;
    panel.id = panelId;
    trigger.setAttribute("popovertarget", panelId);

    const swatches = [...panel.querySelectorAll<HTMLButtonElement>("[data-palette-id]")];

    // Fallback placement when CSS anchor positioning (`position-area`) is unavailable.
    panel.addEventListener("beforetoggle", (event) => {
      const toggleEvent = event as ToggleEvent;
      if (toggleEvent.newState !== "open" || CSS.supports("position-area: block-end")) return;
      const rect = trigger.getBoundingClientRect();
      const panelWidth = 176;
      const margin = 8;
      const left = Math.min(
        Math.max(margin, rect.right - panelWidth),
        window.innerWidth - panelWidth - margin,
      );
      panel.style.inset = "auto";
      panel.style.margin = "0";
      panel.style.top = `${Math.round(rect.bottom + 8)}px`;
      panel.style.left = `${Math.round(left)}px`;
    });

    panel.addEventListener("toggle", (event) => {
      const open = (event as ToggleEvent).newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      if (open) panel.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    });

    for (const swatch of swatches) {
      swatch.addEventListener("click", () => {
        const id = swatch.dataset["paletteId"];
        if (isPaletteId(id)) choose(id);
      });
      swatch.addEventListener("keydown", (event) => {
        const step = ARROW_STEP[event.key];
        if (!step) return;
        event.preventDefault();
        const next =
          swatches[(swatches.indexOf(swatch) + step + swatches.length) % swatches.length];
        const id = next?.dataset["paletteId"];
        if (next && isPaletteId(id)) {
          choose(id);
          next.focus();
        }
      });
    }
  });
}
