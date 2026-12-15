import type { ReviewPosition } from "@spoolsync/core/workflow";
import { t } from "@spoolsync/web-shared/i18n";

/** Screen reader text for the pair now showing. */
export function pairAnnouncement(view: ReviewPosition, description: string): string {
  return t("sync.queue.pair", {
    position: view.position,
    total: view.total,
    description,
    pending: view.pending,
  });
}

/** Screen reader text after a key press, so the result is heard without looking at the page. */
export function resultAnnouncement(
  action: "same" | "different" | "skip" | "undo" | "none",
  view: ReviewPosition,
): string {
  const prefix =
    action === "same"
      ? t("sync.queue.same")
      : action === "different"
        ? t("sync.queue.different")
        : action === "skip"
          ? t("sync.queue.skip")
          : action === "undo"
            ? t("sync.queue.undo")
            : "";
  if (view.current) return prefix;
  if (view.pending > 0)
    return `${prefix} ${t("sync.queue.allSkipped", { count: view.skipped })}`.trim();
  return `${prefix} ${t("sync.queue.allReviewed")}`.trim();
}
