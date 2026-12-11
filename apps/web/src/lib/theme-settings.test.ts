import { expect, test } from "bun:test";

import {
  PALETTE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  applySavedAppearance,
  readPaletteChoice,
  readTheme,
  savePaletteChoice,
  saveTheme,
} from "./theme-settings";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function fakeRoot() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
}

test("reads saved theme and palette, falling back to defaults for unknown values", () => {
  expect(readTheme(memoryStorage({ [THEME_STORAGE_KEY]: "dark" }))).toBe("dark");
  expect(readTheme(memoryStorage({ [THEME_STORAGE_KEY]: "neon" }))).toBe("system");
  expect(readTheme(null)).toBe("system");
  expect(readPaletteChoice(memoryStorage({ [PALETTE_STORAGE_KEY]: "ocean" }))).toBe("ocean");
  expect(readPaletteChoice(memoryStorage({ [PALETTE_STORAGE_KEY]: "<script>" }))).toBe("filament");
});

test("defaults are not stored", () => {
  const storage = memoryStorage({
    [THEME_STORAGE_KEY]: "light",
    [PALETTE_STORAGE_KEY]: "teal",
  });
  expect(saveTheme("system", storage)).toBe(true);
  expect(savePaletteChoice("filament", storage)).toBe(true);
  expect(storage.data.size).toBe(0);
  saveTheme("dark", storage);
  savePaletteChoice("rose", storage);
  expect(Object.fromEntries(storage.data)).toEqual({
    [THEME_STORAGE_KEY]: "dark",
    [PALETTE_STORAGE_KEY]: "rose",
  });
});

test("a storage failure is reported, not thrown", () => {
  const blocked = {
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  expect(saveTheme("dark", blocked)).toBe(false);
  expect(saveTheme("dark", null)).toBe(false);
});

test("applies attributes only for non-default choices", () => {
  const root = fakeRoot();
  applySavedAppearance(
    root,
    memoryStorage({
      [THEME_STORAGE_KEY]: "light",
      [PALETTE_STORAGE_KEY]: "violet",
    }),
  );
  expect(Object.fromEntries(root.attributes)).toEqual({
    "data-theme": "light",
    "data-palette": "violet",
  });
  applySavedAppearance(root, memoryStorage());
  expect(root.attributes.size).toBe(0);
});
