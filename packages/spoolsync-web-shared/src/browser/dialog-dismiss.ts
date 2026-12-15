/** Closing modal dialogs: the backdrop click, and `commandfor` buttons on older browsers. */

/**
 * Enables click-outside dismissal on a modal `<dialog>` using `closedby="any"` with a fallback
 * listener only for browsers that lack `closedBy` (such as Safari). Tests pointer coordinates on
 * both press and release so clicking dialog padding or dragging a text selection onto the backdrop
 * does not dismiss the dialog.
 */
export function enableBackdropDismiss(dialog: HTMLDialogElement): void {
  dialog.setAttribute("closedby", "any");
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const outside = (event: PointerEvent) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedOutside = outside(event);
  });
  dialog.addEventListener("pointerup", (event) => {
    if (pressedOutside && outside(event)) dialog.close();
    pressedOutside = false;
  });
}

/**
 * Global fallback listener for declarative invoker commands (`commandfor` and `command="close" /
 * "show-modal"`) on browsers and test environments lacking native Invoker Commands API support.
 */
if (
  typeof window !== "undefined" &&
  typeof HTMLButtonElement !== "undefined" &&
  !("commandForElement" in HTMLButtonElement.prototype)
) {
  document.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest?.("button[commandfor]");
    if (!button) return;
    const targetId = button.getAttribute("commandfor");
    const command = button.getAttribute("command");
    if (!targetId || !command) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    if (command === "close" && target instanceof HTMLDialogElement) {
      target.close();
    } else if (command === "show-modal" && target instanceof HTMLDialogElement) {
      target.showModal();
    }
  });
}
