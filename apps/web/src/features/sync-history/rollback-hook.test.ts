import { afterEach, expect, test } from "bun:test";

import { updatePreferences } from "../settings/preferences";
import { rollbackEnabled } from "./rollback-hook";

afterEach(() => localStorage.clear());

test("saving a rollback file is on until the person turns it off", () => {
  localStorage.clear();
  expect(rollbackEnabled()).toBe(true);
  updatePreferences({ rollbackBeforeApply: false });
  expect(rollbackEnabled()).toBe(false);
});
