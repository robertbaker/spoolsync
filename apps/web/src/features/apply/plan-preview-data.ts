import {
  changeParts,
  describeBulkEdit,
  type BulkEdit,
  formatValue,
  isBlank,
  type PlannedChange,
} from "@spoolsync/core/core/compare";
import { COMPARABLE_FIELDS } from "@spoolsync/core/core/model";
import { t, type MessageKey } from "@spoolsync/web-shared/i18n";

import { spoolTitle } from "../inventory/spool-title";

const fieldLabel = (field: string) => t(`app.field.${field}` as MessageKey);

export interface PreviewItem {
  key: string;
  label: string;
  /** A few words naming the change, for the undo history. */
  short: string;
  excluded: boolean;
}

export interface PreviewSpool {
  groupId: string;
  /** What the bulk edit on this group sets, when one applies. */
  bulkEdit?: string;
  title: string;
  kind: "update" | "create";
  items: PreviewItem[];
}

function linkText(links: object): string {
  return Object.entries(links)
    .map(([name, value]) => `${name} ${String(value)}`)
    .join(", ");
}

/** What a service will be asked to write, one entry per spool and one item per excludable part. */
export function previewPlan(
  changes: readonly PlannedChange[],
  excluded: ReadonlySet<string>,
  edits: ReadonlyMap<string, BulkEdit> = new Map(),
): PreviewSpool[] {
  return changes.map((change) => {
    const keys = changeParts(change);
    const item = (key: string, label: string, short: string): PreviewItem => ({
      key,
      label,
      short,
      excluded: excluded.has(key),
    });
    const edit = edits.get(change.groupId);
    const bulkEdit = edit ? describeBulkEdit(edit) : undefined;
    const fromBulk = (field: string) =>
      edit !== undefined &&
      ((field === "location" && edit.location !== undefined) ||
        (field === "comment" && (edit.note !== undefined || edit.tag !== undefined)));
    if (change.kind === "create") {
      const values = COMPARABLE_FIELDS.filter((field) => !isBlank(change.values[field])).map(
        (field) => `${fieldLabel(field)} ${formatValue(field, change.values[field])}`,
      );
      const links = Object.keys(change.links).length
        ? t("sync.preview.linkIdsIn", { links: linkText(change.links) })
        : "";
      return {
        groupId: change.groupId,
        ...(bulkEdit ? { bulkEdit } : {}),
        title: t("sync.preview.newSpool", {
          name:
            [change.values.vendor, change.values.material, change.values.name]
              .filter(Boolean)
              .join(" ") || t("sync.preview.spool"),
        }),
        kind: "create" as const,
        items: [
          item(
            keys[0]!.key,
            `${t("sync.preview.createWith", { values: values.join("; ") })}${links}`,
            t("sync.preview.theNewSpool"),
          ),
        ],
      };
    }
    return {
      groupId: change.groupId,
      ...(bulkEdit ? { bulkEdit } : {}),
      title: `${spoolTitle(change.spool)} (#${change.spool.sourceId})`,
      kind: "update" as const,
      items: keys.map((part) => {
        if (part.kind === "links")
          return item(
            part.key,
            t("sync.preview.linkIds", { links: linkText(change.links) }),
            t("sync.preview.linkIdsLabel"),
          );
        if (part.kind === "tags")
          return item(
            part.key,
            t("sync.preview.addTags", { tags: change.tigertagTags?.join(", ") ?? "" }),
            t("sync.preview.tagsLabel"),
          );
        const field = part.field!;
        const found = change.changes.find((candidate) => candidate.field === field)!;
        return item(
          part.key,
          `${fieldLabel(field)}: ${formatValue(field, found.from)} → ${formatValue(field, found.to)}${fromBulk(field) ? t("sync.preview.bulk") : ""}`,
          fieldLabel(field),
        );
      }),
    };
  });
}
