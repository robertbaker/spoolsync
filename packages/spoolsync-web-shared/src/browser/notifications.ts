/** Inline notices and transient toasts built in script. */

import { t } from "../i18n";
import { h, type Child } from "./dom-elements";

const TONES = {
  success: "border-success/40 bg-success/10",
  error: "border-error/40 bg-error/10",
  warning: "border-warning/40 bg-warning/10",
  info: "border-info/40 bg-info/10",
} as const;

export type Tone = keyof typeof TONES;

export function notice(tone: Tone, title: string, ...body: Child[]): HTMLElement {
  return h(
    "div",
    {
      class: `rounded-md border p-4 text-sm ${TONES[tone]}`,
      role: tone === "error" ? "alert" : "status",
    },
    h("p", { class: "font-semibold" }, title),
    ...body,
  );
}

/** Transient toast notification (popover="manual" pattern with auto-dismiss). */
export function showToast(
  message: string,
  tone: Tone = "info",
  // Errors stay longer (WCAG 2.2.1): people need time to read what went wrong.
  durationMs = tone === "error" ? 8000 : 2800,
  // A link-styled button after the message; using it also dismisses the toast.
  action?: { label: string; run: () => void },
): HTMLElement {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = h("div", {
      id: "toast-container",
      class:
        "fixed bottom-[var(--toast-bottom)] right-5 z-[100] flex flex-col gap-2 pointer-events-none max-w-sm w-full px-4 sm:px-0",
      role: "region",
      "aria-label": t("app.toast.region"),
    });
    document.body.append(container);
  }

  const actionButton =
    action &&
    h(
      "button",
      {
        type: "button",
        class:
          "rounded font-semibold underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
      },
      action.label,
    );

  const toast = h(
    "div",
    {
      class: `pointer-events-auto flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm shadow-lg backdrop-blur-md transition-all duration-200 motion-reduce:transition-none opacity-0 translate-y-2 bg-card ${TONES[tone]}`,
      role: tone === "error" ? "alert" : "status",
    },
    h("span", { class: "font-medium leading-snug" }, message, actionButton && " ", actionButton),
    h(
      "button",
      {
        type: "button",
        class:
          "ml-2 inline-flex size-7 shrink-0 items-center justify-center rounded text-xs opacity-70 hover:opacity-100 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        "aria-label": t("app.toast.dismiss"),
        "data-toast-dismiss": "",
      },
      h("span", { "aria-hidden": "true" }, "✕"),
    ),
  );

  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hovered = false;
  let focused = false;
  let dismissed = false;
  const dismiss = (restoreFocus = false) => {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(timer);
    if (restoreFocus && toast.contains(document.activeElement)) {
      const sibling = toast.nextElementSibling ?? toast.previousElementSibling;
      const nextButton = sibling?.querySelector<HTMLElement>("button");
      if (nextButton) nextButton.focus();
      else if (opener?.isConnected) opener.focus();
    }
    // The fade-out should not leave invisible controls in the tab order.
    toast.inert = true;
    toast.classList.add("opacity-0", "translate-y-2");
    setTimeout(() => toast.remove(), 200);
  };
  const arm = () => {
    clearTimeout(timer);
    if (!dismissed && !hovered && !focused && durationMs > 0)
      timer = setTimeout(() => dismiss(false), durationMs);
  };
  // Keep the timer paused until both pointer and keyboard focus have left the toast.
  toast.addEventListener("pointerenter", () => {
    hovered = true;
    clearTimeout(timer);
  });
  toast.addEventListener("pointerleave", () => {
    hovered = false;
    arm();
  });
  toast.addEventListener("focusin", () => {
    focused = true;
    clearTimeout(timer);
  });
  toast.addEventListener("focusout", (event) => {
    if (!toast.contains(event.relatedTarget as Node | null)) {
      focused = false;
      arm();
    }
  });

  toast.querySelector("[data-toast-dismiss]")?.addEventListener("click", () => dismiss(true));
  actionButton?.addEventListener("click", () => {
    dismiss(true);
    action?.run();
  });
  container.append(toast);
  requestAnimationFrame(() => {
    toast.classList.remove("opacity-0", "translate-y-2");
  });

  arm();

  return toast;
}
