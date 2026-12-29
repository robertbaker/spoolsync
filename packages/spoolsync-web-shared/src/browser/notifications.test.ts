import { expect, spyOn, test } from "bun:test";

import { showToast } from "./notifications";

test("a toast stays available while either hovered or focused", () => {
  document.body.replaceChildren();
  const timers = spyOn(globalThis, "setTimeout");
  const countTimers = () => timers.mock.calls.filter(([, delay]) => delay === 8765).length;
  try {
    const toast = showToast("Export ready", "info", 8765);
    expect(countTimers()).toBe(1);
    toast.dispatchEvent(new Event("pointerenter"));
    toast.dispatchEvent(new FocusEvent("focusin"));
    toast.dispatchEvent(new Event("pointerleave"));
    expect(countTimers()).toBe(1);
    toast.dispatchEvent(new Event("pointerenter"));
    toast.dispatchEvent(new FocusEvent("focusout", { relatedTarget: document.body }));
    expect(countTimers()).toBe(1);
    toast.dispatchEvent(new Event("pointerleave"));
    expect(countTimers()).toBe(2);

    toast.querySelector<HTMLButtonElement>("[data-toast-dismiss]")!.click();
    expect(toast.inert).toBe(true);
    toast.dispatchEvent(new Event("pointerleave"));
    expect(countTimers()).toBe(2);
  } finally {
    timers.mockRestore();
  }
});
