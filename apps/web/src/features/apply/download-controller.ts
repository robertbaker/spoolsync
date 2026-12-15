import type { PlannedChange } from "@spoolsync/core/core/compare";
import type { LoadResult, WritableSourceId } from "@spoolsync/core/core/model";
import type { exportInventory } from "@spoolsync/core/workflow";
import { h } from "@spoolsync/web-shared/browser/dom-elements";
import { notice } from "@spoolsync/web-shared/browser/notifications";
import { t } from "@spoolsync/web-shared/i18n";

import { cleanErrorText, type SyncHistoryRecord } from "../sync-history/history-storage";
import { downloadPresentation, type DownloadPresentation } from "./download-presentation";

export interface DownloadDependencies {
  exportInventory: typeof exportInventory;
  download(filename: string, content: string | Uint8Array, mediaType: string): void;
  today(): string;
  presentation?(source: WritableSourceId): DownloadPresentation;
  /** Called once per finished download attempt, successful or not. */
  record?(entry: SyncHistoryRecord): void;
}

export interface DownloadButtonOptions {
  label: string;
  variant: "primary" | "outline";
  alternateIndex?: number;
}

/** Shared export/download lifecycle; format-specific copy is supplied by presentation metadata. */
export class DownloadController {
  private readonly dependencies: DownloadDependencies;

  constructor(dependencies: DownloadDependencies) {
    this.dependencies = dependencies;
  }

  button(
    source: WritableSourceId,
    inventory: () => LoadResult,
    changes: PlannedChange[],
    status: HTMLElement,
    options: DownloadButtonOptions,
  ): HTMLButtonElement {
    return button(
      options.label,
      () => {
        void this.run(source, inventory, changes, status, options.alternateIndex);
      },
      options.variant,
    );
  }

  private remember(source: WritableSourceId, changes: PlannedChange[], error?: string): void {
    const updates = changes.filter((change) => change.kind === "update").length;
    try {
      this.dependencies.record?.({
        source,
        via: "download",
        updates,
        creations: changes.length - updates,
        succeeded: error ? 0 : changes.length,
        failed: error ? changes.length || 1 : 0,
        ...(error ? { error: cleanErrorText(error) } : {}),
      });
    } catch {
      // A history failure must never hide the result of the download itself.
    }
  }

  async run(
    source: WritableSourceId,
    inventory: () => LoadResult,
    changes: PlannedChange[],
    status: HTMLElement,
    alternateIndex?: number,
  ): Promise<void> {
    try {
      const result = await this.dependencies.exportInventory(source, inventory(), changes);
      const alternate =
        alternateIndex === undefined ? undefined : result.alternateFiles?.[alternateIndex];
      const mediaType = alternate?.mediaType ?? result.mediaType;
      const presentation = this.dependencies.presentation?.(source) ?? downloadPresentation(source);
      const extension =
        alternate?.extension ??
        presentation.extension ??
        result.extension ??
        (mediaType === "text/csv" ? "csv" : "json");
      const warnings = [...result.warnings, ...(alternate?.warnings ?? [])];
      this.dependencies.download(
        `${presentation.prefix}-${this.dependencies.today()}.${extension}`,
        alternate?.text ?? result.bytes ?? result.text,
        mediaType,
      );
      this.remember(source, changes);
      const message = presentation.describe(result);
      status.replaceChildren(
        notice(
          message.tone ?? (warnings.length ? "warning" : "success"),
          message.title,
          h("p", { class: "mt-1" }, message.detail),
          ...warnings.map((warning) => h("p", { class: "mt-1" }, warning)),
        ),
      );
    } catch (error) {
      this.remember(source, changes, error instanceof Error ? error.message : String(error));
      reportExportError(status, error);
    }
  }
}

function button(
  label: string,
  onClick: () => void,
  variant: "primary" | "outline" = "outline",
  attrs: Record<string, string> = {},
): HTMLButtonElement {
  const classes =
    variant === "primary"
      ? "rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
      : "rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50";
  const element = h("button", { type: "button", class: classes, ...attrs }, label);
  element.addEventListener("click", onClick);
  return element;
}

function reportExportError(status: HTMLElement, error: unknown): void {
  status.replaceChildren(
    notice(
      "error",
      t("app.apply.exportFailed"),
      h("p", { class: "mt-1" }, error instanceof Error ? error.message : String(error)),
    ),
  );
}
