import { beforeEach, expect, test } from "bun:test";

import {
  changeRollbackSelection,
  newRollbackSelection,
  restoreRollbackSelection,
} from "@spoolsync/core/workflow";

import { readRollbackSelection, saveRollbackSelection } from "./rollback-selection-history";

const storageKey = "spoolsync:rollback-selections";

beforeEach(() => sessionStorage.removeItem(storageKey));

test("recovers saved choices when the selection history is damaged", () => {
  sessionStorage.setItem(
    storageKey,
    JSON.stringify([
      [
        "rollback",
        { selected: ["outside-filter"], undo: [{ keys: [false], include: true }], redo: [] },
      ],
    ]),
  );
  expect(readRollbackSelection("rollback")).toEqual(newRollbackSelection(["outside-filter"]));
});

test("saves the current choices when undo history exceeds storage quota", () => {
  const initial = newRollbackSelection(["outside-filter", "one", "two"]);
  const next = changeRollbackSelection(initial, ["one", "two"], false);
  const storage = sessionStorage;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")!;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: storage.getItem.bind(storage),
      setItem(key: string, value: string) {
        if (value.includes('"undo"'))
          throw new DOMException("Storage is full", "QuotaExceededError");
        storage.setItem(key, value);
      },
    },
  });
  try {
    expect(saveRollbackSelection("rollback", next)).toBe("selection");
    expect(readRollbackSelection("rollback")).toEqual(newRollbackSelection(["outside-filter"]));
    expect(restoreRollbackSelection(next, "undo")?.state.selected).toEqual(initial.selected);
  } finally {
    Object.defineProperty(globalThis, "sessionStorage", descriptor);
  }
});
