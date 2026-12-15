import { enableBackdropDismiss } from "../../browser/dialog-dismiss";
import { h } from "../../browser/dom-elements";

const SHORTCUTS: Array<[string, string]> = [
  ["/", "Focus the search on this page"],
  ["?", "Show this list of shortcuts"],
  ["Ctrl/Cmd + K", "Open the command palette: jump to a page or run an action"],
  ["Ctrl/Cmd + B", "Collapse or expand the sidebar (opens the menu on a phone)"],
  ["Esc", "Close a dialog"],
];

let dialog: HTMLDialogElement | undefined;

/** Builds the dialog on first use so pages that never open it do not pay for it. */
function ensureDialog(): HTMLDialogElement {
  if (dialog) return dialog;
  const close = h(
    "button",
    {
      type: "button",
      commandfor: "shortcuts-dialog",
      command: "close",
      autofocus: "",
      class:
        "min-h-11 sm:min-h-0 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    },
    "Close",
  );
  dialog = h(
    "dialog",
    {
      id: "shortcuts-dialog",
      closedby: "any",
      class:
        "m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border bg-background p-0 text-foreground shadow-layered backdrop:bg-black/25 backdrop:backdrop-blur-xs",
      "aria-labelledby": "shortcuts-title",
    },
    h(
      "div",
      { class: "p-6" },
      h(
        "h2",
        { id: "shortcuts-title", class: "text-xl font-bold tracking-tight" },
        "Keyboard shortcuts",
      ),
      h(
        "dl",
        { class: "mt-4 space-y-3 text-sm" },
        ...SHORTCUTS.flatMap(([key, description]) => [
          h(
            "div",
            { class: "flex items-center gap-3" },
            h(
              "dt",
              {},
              h(
                "kbd",
                {
                  class:
                    "inline-block min-w-8 rounded-md border bg-muted px-2 py-1 text-center font-mono text-xs",
                },
                key,
              ),
            ),
            h("dd", { class: "text-muted-foreground" }, description),
          ),
        ]),
      ),
      h("div", { class: "mt-6 flex justify-end" }, close),
    ),
  );
  enableBackdropDismiss(dialog);
  document.body.append(dialog);
  return dialog;
}

export function openShortcutsHelp(): void {
  const element = ensureDialog();
  if (!element.open) element.showModal();
}
