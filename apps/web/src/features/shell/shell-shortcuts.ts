import type { MessageKey } from "@spoolsync/web-shared/i18n";

/** The part of a keyboard event the shortcut rules read, so they can be tested without a browser. */
export interface ShortcutKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
}

export interface ShortcutContext {
  /** Focus is in a field that needs plain keystrokes (see `isTypingTarget`). */
  typing: boolean;
  /** A modal dialog is open; only the palette toggle still works then. */
  modalOpen: boolean;
  /** Milliseconds from any steady clock, for the two-key "G then …" sequences. */
  now: number;
}

/** Second keys after "G" and the route each one opens. */
export const GO_KEYS = {
  i: "inventory",
  n: "insights",
  s: "review",
  h: "tools",
  w: "workshop",
  ",": "settings",
  a: "load",
} as const;

export type GoRoute = (typeof GO_KEYS)[keyof typeof GO_KEYS];

export type ShellShortcut =
  | { kind: "palette" }
  | { kind: "help" }
  | { kind: "search" }
  | { kind: "go"; route: GoRoute }
  /** "G" was pressed; the next key may finish a sequence. */
  | { kind: "pending" };

/** How long "G" waits for its second key. */
export const SEQUENCE_TIMEOUT_MS = 1500;

/** Holds the one piece of state shortcuts need: when "G" was last pressed. */
export class ShortcutSequence {
  private pendingSince: number | null = null;

  handle(event: ShortcutKey, context: ShortcutContext): ShellShortcut | null {
    if (event.defaultPrevented || event.isComposing) return null;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    // Ctrl/Cmd+K works everywhere, including text fields, as in most apps.
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === "k") {
      this.pendingSince = null;
      return { kind: "palette" };
    }
    if (context.typing || context.modalOpen || event.ctrlKey || event.metaKey || event.altKey) {
      this.pendingSince = null;
      return null;
    }

    const pending =
      this.pendingSince !== null && context.now - this.pendingSince <= SEQUENCE_TIMEOUT_MS;
    this.pendingSince = null;
    if (pending && Object.hasOwn(GO_KEYS, key))
      return { kind: "go", route: GO_KEYS[key as keyof typeof GO_KEYS] };

    if (event.key === "?") return { kind: "help" };
    if (event.key === "/") return { kind: "search" };
    if (key === "g" && !event.shiftKey) {
      this.pendingSince = context.now;
      return { kind: "pending" };
    }
    return null;
  }
}

/**
 * The shortcuts help list: keys as shown (with "then" translated when drawn), then the message
 * saying what they do.
 */
export const SHORTCUTS: ReadonlyArray<readonly [string, MessageKey]> = [
  ["Ctrl/Cmd + K", "app.keys.palette"],
  ["?", "app.keys.help"],
  ["/", "app.keys.search"],
  ["G then I", "app.keys.inventory"],
  ["G then N", "app.keys.insights"],
  ["G then S", "app.keys.review"],
  ["G then H", "app.keys.tools"],
  ["G then W", "app.keys.workshop"],
  ["G then ,", "app.keys.settings"],
  ["G then A", "app.keys.load"],
  ["Ctrl/Cmd + Z", "app.keys.undo"],
  ["Esc", "app.keys.escape"],
];
