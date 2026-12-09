import type { BulkEdit, PlannedChange } from "@spoolsync/core/core/compare";
import { SOURCE_LABELS, type WritableSourceId } from "@spoolsync/core/core/model";

import { h } from "../dom";
import { previewPlan, type PreviewSpool } from "./plan-preview-data";

export { previewPlan, type PreviewItem, type PreviewSpool } from "./plan-preview-data";

export interface PreviewControls {
  isOpen(source: WritableSourceId): boolean;
  setOpen(source: WritableSourceId, open: boolean): void;
  setExcluded(key: string, excluded: boolean, label: string): void;
  /** Removes the bulk edit on a group; when absent the preview offers no such button. */
  clearBulkEdit?(groupId: string): void;
}

/** A collapsible dry-run of one service's writes, with a checkbox for every change. */
export function renderPreview(
  source: WritableSourceId,
  full: readonly PlannedChange[],
  excluded: ReadonlySet<string>,
  controls: PreviewControls,
  edits: ReadonlyMap<string, BulkEdit> = new Map(),
): HTMLElement {
  const spools = previewPlan(full, excluded, edits);
  const items = spools.flatMap((spool) => spool.items);
  const included = items.filter((item) => !item.excluded).length;
  const details = h(
    "details",
    { class: "mt-3 rounded-lg border", "data-preview": source },
    h(
      "summary",
      { class: "cursor-pointer px-3 py-2 text-sm font-medium" },
      `Preview changes to ${SOURCE_LABELS[source]} (${included} of ${items.length} included)`,
    ),
    h(
      "div",
      { class: "grid gap-3 px-3 pb-3" },
      h(
        "p",
        { class: "text-xs text-muted-foreground" },
        "Exactly what will be written. Untick a change to leave it out of Apply and the downloads.",
      ),
      ...spools.map((spool, index) => {
        const headingId = `preview-${source}-${index}`;
        return h(
          "section",
          { "aria-labelledby": headingId },
          h("h4", { id: headingId, class: "text-sm font-medium" }, spool.title),
          spool.bulkEdit && controls.clearBulkEdit
            ? h(
                "p",
                { class: "mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" },
                `Bulk edit: ${spool.bulkEdit}.`,
                clearButton(spool, controls.clearBulkEdit),
              )
            : null,
          h(
            "ul",
            { class: "mt-1 grid list-none gap-1 pl-0" },
            ...spool.items.map((item) => {
              const box = h("input", {
                type: "checkbox",
                class: "mt-0.5 size-4 shrink-0",
                "data-change-key": item.key,
                "aria-describedby": headingId,
              });
              box.checked = !item.excluded;
              box.addEventListener("change", () =>
                controls.setExcluded(
                  item.key,
                  !box.checked,
                  `${box.checked ? "including" : "excluding"} ${item.short} for ${spool.title}`,
                ),
              );
              return h(
                "li",
                { class: "plan-item", "data-excluded": String(item.excluded) },
                h(
                  "label",
                  { class: "flex cursor-pointer items-start gap-2 text-sm" },
                  box,
                  h("span", { class: "plan-item-text text-muted-foreground" }, item.label),
                  item.excluded
                    ? h("span", { class: "text-xs font-medium whitespace-nowrap" }, "(excluded)")
                    : null,
                ),
              );
            }),
          ),
        );
      }),
    ),
  );
  details.open = controls.isOpen(source);
  details.addEventListener("toggle", () => controls.setOpen(source, details.open));
  return details;
}

function clearButton(spool: PreviewSpool, clear: (groupId: string) => void): HTMLButtonElement {
  const element = h(
    "button",
    {
      type: "button",
      class:
        "touch-target rounded border px-2.5 py-1 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
      "aria-label": `Clear the bulk edit for ${spool.title}`,
    },
    "Clear",
  );
  element.addEventListener("click", () => clear(spool.groupId));
  return element;
}
