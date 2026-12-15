import { expect, test } from "bun:test";

import { healthHistoryLimit } from "./health-batch";
import {
  changeHealthSelection,
  restoreHealthSelection,
  type HealthSelection,
} from "./health-selection";

const empty: HealthSelection = { selected: new Set(), undo: [], redo: [] };

test("a change can be undone and redone, and an unchanged selection records nothing", () => {
  const one = changeHealthSelection(empty, new Set(["a"]), "Select");
  expect(changeHealthSelection(one, new Set(["a"]), "Select")).toBe(one);
  const undone = restoreHealthSelection(one, "undo")!;
  expect([...undone.state.selected]).toEqual([]);
  expect(undone.action).toBe("Select");
  expect([...restoreHealthSelection(undone.state, "redo")!.state.selected]).toEqual(["a"]);
  expect(restoreHealthSelection(empty, "undo")).toBeNull();
});

test("only the latest steps are kept", () => {
  let state = empty;
  for (let index = 0; index < healthHistoryLimit + 5; index++)
    state = changeHealthSelection(state, new Set([String(index)]), "Select");
  expect(state.undo).toHaveLength(healthHistoryLimit);
});
