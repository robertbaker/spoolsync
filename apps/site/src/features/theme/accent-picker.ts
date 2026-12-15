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
  const pickers = [...document.querySelectorAll<HTMLDetailsElement>("[data-accent-picker]")];
  if (pickers.length === 0) return;

  const reflect = (id: PaletteId) => {
    const label = PALETTES.find((palette) => palette.id === id)?.label ?? "";
    for (const picker of pickers) {
      for (const swatch of picker.querySelectorAll<HTMLButtonElement>("[data-palette-id]")) {
        const on = swatch.dataset["paletteId"] === id;
        swatch.setAttribute("aria-checked", String(on));
        swatch.tabIndex = on ? 0 : -1;
      }
      const summary = picker.querySelector("summary");
      if (summary) summary.title = `Accent color: ${label}`;
    }
  };

  const choose = (id: PaletteId) => {
    applyPalette(id);
    reflect(id);
  };

  reflect(readPalette());
  for (const picker of pickers) {
    const swatches = [...picker.querySelectorAll<HTMLButtonElement>("[data-palette-id]")];
    picker.addEventListener("toggle", () => {
      if (picker.open) picker.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    });
    // A click outside, or Escape, closes the open picker.
    document.addEventListener("click", (event) => {
      if (picker.open && event.target instanceof Node && !picker.contains(event.target))
        picker.open = false;
    });
    for (const swatch of swatches) {
      swatch.addEventListener("click", () => {
        const id = swatch.dataset["paletteId"];
        if (isPaletteId(id)) choose(id);
      });
      swatch.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          picker.open = false;
          picker.querySelector("summary")?.focus();
          return;
        }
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
  }
}
