import { expect, test } from "bun:test";

import {
  GO_KEYS,
  SEQUENCE_TIMEOUT_MS,
  SHORTCUTS,
  ShortcutSequence,
  type ShortcutKey,
} from "./shell-shortcuts";

const key = (value: string, extra: Partial<ShortcutKey> = {}): ShortcutKey => ({
  key: value,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...extra,
});
const idle = { typing: false, modalOpen: false, now: 0 };

test("Ctrl+K and Cmd+K open the palette, even while typing or in a dialog", () => {
  const sequence = new ShortcutSequence();
  expect(sequence.handle(key("k", { ctrlKey: true }), { ...idle, typing: true })).toEqual({
    kind: "palette",
  });
  expect(sequence.handle(key("K", { metaKey: true }), { ...idle, modalOpen: true })).toEqual({
    kind: "palette",
  });
  expect(sequence.handle(key("k", { ctrlKey: true, shiftKey: true }), idle)).toBeNull();
  expect(sequence.handle(key("k", { ctrlKey: true, defaultPrevented: true }), idle)).toBeNull();
});

test("? and / work outside text fields and dialogs only", () => {
  const sequence = new ShortcutSequence();
  expect(sequence.handle(key("?", { shiftKey: true }), idle)).toEqual({ kind: "help" });
  expect(sequence.handle(key("/"), idle)).toEqual({ kind: "search" });
  expect(sequence.handle(key("/"), { ...idle, typing: true })).toBeNull();
  expect(sequence.handle(key("?"), { ...idle, modalOpen: true })).toBeNull();
});

test("G then a letter goes to a screen within the time limit", () => {
  const sequence = new ShortcutSequence();
  expect(sequence.handle(key("g"), { ...idle, now: 100 })).toEqual({ kind: "pending" });
  expect(sequence.handle(key("s"), { ...idle, now: 600 })).toEqual({ kind: "go", route: "review" });
  // The sequence is used up.
  expect(sequence.handle(key("s"), { ...idle, now: 700 })).toBeNull();

  sequence.handle(key("g"), { ...idle, now: 1000 });
  expect(sequence.handle(key("h"), { ...idle, now: 1000 + SEQUENCE_TIMEOUT_MS + 1 })).toBeNull();

  sequence.handle(key("g"), { ...idle, now: 5000 });
  expect(sequence.handle(key(","), { ...idle, now: 5100 })).toEqual({
    kind: "go",
    route: "settings",
  });
});

test("typing between G and its second key cancels the sequence", () => {
  const sequence = new ShortcutSequence();
  sequence.handle(key("g"), idle);
  expect(sequence.handle(key("i"), { ...idle, typing: true })).toBeNull();
  expect(sequence.handle(key("i"), idle)).toBeNull();
});

test("the help list names every G shortcut", () => {
  const listed = SHORTCUTS.map(([keys]) => keys);
  for (const letter of Object.keys(GO_KEYS))
    expect(listed).toContain(`G then ${letter.toUpperCase()}`);
});
