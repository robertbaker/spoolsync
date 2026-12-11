import type { BackupInspection, RestoreResult } from "~/lib/saved-data";

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

export interface BackupGroupCount {
  group: string;
  count: number;
}

/** How many accepted entries each saved-data group has, in the order the file lists them. */
export function acceptedGroups(inspection: BackupInspection): BackupGroupCount[] {
  const counts = new Map<string, number>();
  for (const entry of inspection.accepted) {
    const name = entry.group ?? "Other";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([group, count]) => ({ group, count }));
}

/** "Preferences: 3 entries; File history: 1 entry" */
export function acceptedSummary(inspection: BackupInspection): string {
  return acceptedGroups(inspection)
    .map(({ group, count }) => `${group}: ${plural(count, "entry", "entries")}`)
    .join("; ");
}

/** The line shown after a file was read, before anything is restored. */
export function describeInspection(fileName: string, inspection: BackupInspection): string {
  const saved = inspection.exportedAt
    ? ` (saved ${new Date(inspection.exportedAt).toLocaleString()})`
    : "";
  return `${fileName}${saved} contains ${acceptedSummary(inspection)}.`;
}

/** The line shown after a restore. */
export function describeRestore(result: RestoreResult): string {
  return (
    `Restored ${plural(result.accepted.length, "setting")}` +
    (result.removed.length
      ? `, removed ${result.removed.length} that the backup did not have`
      : "") +
    (result.skipped.length ? `; skipped ${result.skipped.length} that could not be used` : "") +
    ". Reload the app to use them."
  );
}

export const skippedHeading = (inspection: BackupInspection): string =>
  `${plural(inspection.skipped.length, "entry", "entries")} will be skipped`;
