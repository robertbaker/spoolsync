import { expect, test } from "bun:test";

import { changeParts } from "../../core/comparison/exclusions";
import type { PlannedUpdate } from "../../core/comparison/types";
import type { SpoolGroup } from "../../core/match";
import { makeSpool } from "../../core/testing";
import {
  changeSelectionHistory,
  newSelectionHistory,
  restoreSelectionHistory,
} from "./selection-history";
import {
  previewPlanSelection,
  restrictApplySelection,
  reviewGroups,
  summarizeApplyPlan,
} from "./sync-preview";

test("Sync search finds a group by any linked record, including native ID and location", () => {
  const group: SpoolGroup = {
    id: "linked",
    status: "linked",
    members: {
      spoolman: makeSpool("spoolman", "41", { name: "Blue" }),
      bambuddy: makeSpool("bambuddy", "Tag-42", { name: "Ocean", location: "Shelf D" }),
    },
  };
  const other: SpoolGroup = {
    id: "other",
    status: "single",
    members: { spoolman: makeSpool("spoolman", "43") },
  };
  for (const query of ["blue", " OCEAN ", "tag-42", "shelf d"]) {
    expect(reviewGroups([group, other], query, null).matching).toEqual([group]);
  }
});

test("filtered Apply selection changes only matching parts and undoes the bulk action together", () => {
  const changes: PlannedUpdate[] = [
    {
      groupId: "first",
      spool: makeSpool("spoolman", "41", { name: "Long Blue PLA" }),
    },
    {
      groupId: "second",
      spool: makeSpool("spoolman", "42", { name: "Black PETG" }),
    },
  ].map((entry) => ({
    ...entry,
    kind: "update",
    source: "spoolman",
    changes: [
      { field: "location", from: "Shelf A", to: "Shelf B" },
      { field: "comment", from: null, to: "Reviewed" },
    ],
    links: {},
  }));
  const keyOutsideFilter = changeParts(changes[1]!)[0]!.key;
  const before = newSelectionHistory([keyOutsideFilter]);
  const matched = previewPlanSelection(changes, " #41 ", before.selected, false);
  expect(matched.keys).toHaveLength(2);
  const after = changeSelectionHistory(before, matched.keys, true);
  expect(after.undo).toHaveLength(1);
  expect(previewPlanSelection(changes, "", after.selected, true).visible).toEqual([
    { ...changes[1]!, changes: [changes[1]!.changes[1]!] },
  ]);
  const undone = restoreSelectionHistory(after, "undo")!.state;
  expect(undone.selected).toEqual(before.selected);
  expect(restoreSelectionHistory(undone, "redo")?.state.selected).toEqual(after.selected);
  expect(summarizeApplyPlan(new Map([["spoolman", changes]]), undone.selected)[0]).toMatchObject({
    updates: 2,
    creations: 0,
  });

  const changedPlan = new Map([["spoolman" as const, [changes[1]!]]]);
  expect(restrictApplySelection(changedPlan, undone)).toEqual(before);
});

test("an id search with # matches ids that have upper-case letters", () => {
  const change: PlannedUpdate = {
    kind: "update",
    source: "spoolman",
    groupId: "g",
    spool: makeSpool("spoolman", "AbC1", { name: "Blue" }),
    changes: [{ field: "location", from: "A", to: "B" }],
    links: {},
  };
  expect(previewPlanSelection([change], "#abc1", new Set(), false).visible).toEqual([change]);
});
