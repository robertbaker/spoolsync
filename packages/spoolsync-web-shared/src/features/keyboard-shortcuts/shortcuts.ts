/** Whether keyboard input is going to a control that needs plain keystrokes. */
export function isTypingTarget(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"].includes(
      element.type,
    );
  }
  return (
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}

/**
 * Focuses a search field when "/" is pressed outside any text field. `enabled` lets a page choose
 * which of several fields owns the shortcut right now.
 */
export function wireSlashFocus(
  input: HTMLInputElement | null,
  enabled: () => boolean = () => true,
): () => void {
  if (!input) return () => {};
  const onKeydown = (event: KeyboardEvent) => {
    // A field that has left the page can never take focus again; stop listening for it.
    if (!input.isConnected) {
      dispose();
      return;
    }
    if (event.key !== "/" || event.isComposing || event.ctrlKey || event.metaKey || event.altKey)
      return;
    if (event.defaultPrevented || isTypingTarget(document.activeElement) || !enabled()) return;
    if (input.disabled || input.closest("[inert]")) return;
    if (input.offsetParent === null && getComputedStyle(input).position !== "fixed") return;
    input.focus();
    // A modal can make the field inert without an explicit [inert] ancestor. Leave the
    // keystroke alone if the browser declined to focus the field.
    if (document.activeElement !== input) return;
    event.preventDefault();
    input.select();
  };
  const dispose = () => document.removeEventListener("keydown", onKeydown);
  document.addEventListener("keydown", onKeydown);
  return dispose;
}

/** Clears a search input on Escape when it has text, dispatching an input event so listeners update. */
export function wireEscapeClear(input: HTMLInputElement | null): void {
  if (!input) return;
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !input.value) return;
    event.preventDefault();
    event.stopPropagation();
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
