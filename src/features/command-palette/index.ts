import { closePalette, isPaletteOpen, openPalette } from "./dialog";

export { openPalette } from "./dialog";

/** Ctrl/Cmd+K toggles the palette from anywhere, including text fields, as in most apps. */
export function togglePalette(): void {
  if (isPaletteOpen()) closePalette();
  else openPalette();
}
