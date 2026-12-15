import { beforeEach, expect, test } from "bun:test";

import {
  changeSelectionHistory,
  newSelectionHistory,
  restoreSelectionHistory,
} from "@spoolsync/core/workflow";

import {
  applySelectionId,
  clearApplySelections,
  readApplySelection,
  saveApplySelection,
} from "./apply-selection";

beforeEach(() => clearApplySelections());

test("restores Apply choices and both stacks for the same preview and inventory", () => {
  const id = applySelectionId("first snapshot", false);
  const legacy = new Set(["legacy-location"]);
  const first = changeSelectionHistory(newSelectionHistory([]), ["location", "weight"], true);
  const second = changeSelectionHistory(first, ["weight"], false);
  const undone = restoreSelectionHistory(second, "undo")!.state;
  expect(saveApplySelection(id, undone)).toBe("history");
  expect(readApplySelection(id, legacy)).toEqual(undone);
  expect(readApplySelection(applySelectionId("later snapshot", false), new Set())).toEqual(
    newSelectionHistory([]),
  );
  expect(readApplySelection(applySelectionId("first snapshot", true), legacy)).toEqual(
    newSelectionHistory(legacy),
  );
});
