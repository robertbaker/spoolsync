import { expect, test } from "bun:test";

import { flagPositions, hasFlagAtPosition } from "./flag-positions";

test("a value that looks like a flag is not in flag position", () => {
  expect([...flagPositions(["--spoolman", "--version", "--summary"])]).toEqual([0, 2]);
  expect(hasFlagAtPosition(["--spoolman", "--version"], "--version")).toBe(false);
  expect(hasFlagAtPosition(["--summary", "--version"], "--version")).toBe(true);
  expect(hasFlagAtPosition(["--config-path"], "--config-path")).toBe(true);
});

test("inline values and boolean flags do not swallow the next argument", () => {
  expect(hasFlagAtPosition(["--spoolman=a.json", "--version"], "--version")).toBe(true);
  expect(hasFlagAtPosition(["--summary", "--config-path"], "--config-path")).toBe(true);
});
