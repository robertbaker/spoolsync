import { describe, expect, test } from "bun:test";

import type { AcceptedCleanup } from "@spoolsync/core/core/cleanup";
import type { LoadResult } from "@spoolsync/core/core/model";
import type { AcceptedReference } from "@spoolsync/core/core/reference";
import { makeSpool } from "@spoolsync/core/core/testing";
import { findMatches, planSync } from "@spoolsync/core/planner";

import { acceptedRecordEdits } from "./cleanup-record-edits";

const inventory: LoadResult = {
  source: "spoolman",
  spools: [
    makeSpool("spoolman", "1", { vendor: "esun", density: null }),
    makeSpool("spoolman", "2", { vendor: "Polymaker" }),
  ],
  warnings: [],
  loadedAt: "2026-01-01T00:00:00.000Z",
};

const cleanups: AcceptedCleanup[] = [
  { spoolKey: "spoolman:1", field: "vendor", before: "esun", after: "eSUN" },
  // Made for a value the spool no longer has, so it is left out.
  { spoolKey: "spoolman:2", field: "vendor", before: "polymaker", after: "Polymaker" },
];
const references: AcceptedReference[] = [
  {
    spoolKey: "spoolman:1",
    field: "density",
    before: null,
    after: 1.24,
    providerId: "file",
    referenceId: "r1",
  },
  // The spool is not loaded.
  {
    spoolKey: "spoolman:9",
    field: "density",
    before: null,
    after: 1.24,
    providerId: "file",
    referenceId: "r1",
  },
];

describe("acceptedRecordEdits", () => {
  test("merges accepted cleanups and reference values that still fit the loaded spools", () => {
    const result = acceptedRecordEdits([inventory], {
      cleanups: () => cleanups,
      references: () => references,
    });
    expect(result.edits.get("spoolman:1")).toEqual({ vendor: "eSUN", density: 1.24 });
    expect(result.edits.has("spoolman:2")).toBe(false);
    expect(result).toMatchObject({ cleanup: 1, reference: 1, dropped: 2 });
  });

  test("the Sync plan writes the accepted values", () => {
    const { edits } = acceptedRecordEdits([inventory], {
      cleanups: () => cleanups,
      references: () => references,
    });
    const match = findMatches(inventory.spools, { confirmed: [], rejected: [] });
    const plan = planSync(match.groups, new Map(), match.suggestions, new Map(), edits);
    const update = plan
      .get("spoolman")
      ?.find((change) => change.kind === "update" && change.spool.sourceId === "1");
    expect(
      update?.kind === "update" && update.changes.map((change) => change.field).sort(),
    ).toEqual(["density", "vendor"]);
  });

  test("nothing accepted plans nothing", () => {
    const result = acceptedRecordEdits([inventory], { cleanups: () => [], references: () => [] });
    expect(result).toMatchObject({ cleanup: 0, reference: 0, dropped: 0 });
    expect(result.edits.size).toBe(0);
  });
});
