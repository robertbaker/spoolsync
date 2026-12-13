import type { BackupInspection, RestoreResult } from "~/lib/saved-data";
import { SAVED_GROUPS } from "~/lib/saved-data/groups";

import { savedGroupLabel, tr, trDate } from "./i18n";

/** A backup entry names its group by the English label; show it in the chosen language. */
const groupName = (label: string | null): string => {
  const id = label === null ? undefined : SAVED_GROUPS.find((group) => group.label === label)?.id;
  return id ? savedGroupLabel(id) : (label ?? tr("app.set.backup.other"));
};

export interface BackupGroupCount {
  group: string;
  count: number;
}

/** How many accepted entries each saved-data group has, in the order the file lists them. */
export function acceptedGroups(inspection: BackupInspection): BackupGroupCount[] {
  const counts = new Map<string, number>();
  for (const entry of inspection.accepted) {
    const name = groupName(entry.group);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([group, count]) => ({ group, count }));
}

/** "Preferences: 3 entries; File history: 1 entry" */
export function acceptedSummary(inspection: BackupInspection): string {
  return acceptedGroups(inspection)
    .map(({ group, count }) => `${group}: ${tr("app.set.entries", { count })}`)
    .join("; ");
}

/** The line shown after a file was read, before anything is restored. */
export function describeInspection(fileName: string, inspection: BackupInspection): string {
  const saved = inspection.exportedAt
    ? tr("app.set.backup.savedAt", {
        date: trDate(inspection.exportedAt, { dateStyle: "medium", timeStyle: "short" }),
      })
    : "";
  return tr("app.set.backup.contains", {
    file: fileName,
    saved,
    summary: acceptedSummary(inspection),
  });
}

/** The line shown after a restore. */
export function describeRestore(result: RestoreResult): string {
  return (
    tr("app.set.backup.restored", { count: result.accepted.length }) +
    (result.removed.length ? tr("app.set.backup.removed", { count: result.removed.length }) : "") +
    (result.skipped.length ? tr("app.set.backup.skipped", { count: result.skipped.length }) : "") +
    tr("app.set.reloadToUse")
  );
}

export const skippedHeading = (inspection: BackupInspection): string =>
  tr("app.set.backup.willSkip", { count: inspection.skipped.length });
