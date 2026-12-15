import { expect, test } from "bun:test";

import { isValidEntry } from "./portable";
import type { BackupInspection } from "./saved-data";
import {
  acceptedGroups,
  acceptedSummary,
  describeInspection,
  describeRestore,
  skippedHeading,
} from "./settings-backup";

const inspection: BackupInspection = {
  format: "spoolsync-backup",
  exportedAt: null,
  accepted: [
    { key: "spoolsync:prefs", group: "Preferences" },
    { key: "spoolsync:palette", group: "Preferences" },
    { key: "spoolsync:file-history", group: "File history" },
    { key: "spoolsync:unknown", group: null },
  ],
  skipped: [
    {
      key: "spoolsync:spoolman-token",
      group: "Connections",
      reason: "Connections and tokens are never restored.",
    },
  ],
};

test("groups accepted entries in file order", () => {
  expect(acceptedGroups(inspection)).toEqual([
    { group: "Preferences", count: 2 },
    { group: "File history", count: 1 },
    { group: "Other", count: 1 },
  ]);
  expect(acceptedSummary(inspection)).toBe(
    "Preferences: 2 entries; File history: 1 entry; Other: 1 entry",
  );
  expect(describeInspection("backup.json", inspection)).toBe(
    "backup.json contains Preferences: 2 entries; File history: 1 entry; Other: 1 entry.",
  );
  expect(skippedHeading(inspection)).toBe("1 entry will be skipped");
});

test("restore summary mentions removed and skipped entries", () => {
  expect(describeRestore({ ...inspection, removed: ["spoolsync:watchlist"] })).toBe(
    "Restored 4 settings, removed 1 that the backup did not have; skipped 1 that could not be used. Reload the app to use them.",
  );
  expect(
    describeRestore({
      ...inspection,
      accepted: inspection.accepted.slice(0, 1),
      skipped: [],
      removed: [],
    }),
  ).toBe("Restored 1 setting. Reload the app to use them.");
});

test("isValidEntry accepts workshop 'chosen' label selection", () => {
  expect(
    isValidEntry(
      "spoolsync:label-options",
      JSON.stringify({ preset: "small", selection: "chosen" }),
    ),
  ).toBe(true);
});
