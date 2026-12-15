import { expect, test } from "bun:test";

import { buildSafeCliArgs, validateCliArgs } from "./cli-control";

test("validateCliArgs blocks mutating organize flags when allowWrites is false", () => {
  for (const args of [
    ["organize", "--spoolman", "a.json", "--export-plan", "out.csv"],
    ["organize", "--spoolman", "a.json", "--export-moves=moves.txt"],
    ["organize", "--spoolman", "a.json", "--export-labels", "labels.html"],
    ["organize", "--spoolman", "a.json", "--template", "4x4"],
    ["organize", "--spoolman", "a.json", "--arrange"],
    ["organize", "--spoolman", "a.json", "--reset"],
  ]) {
    expect(() => validateCliArgs(args, false)).toThrow(/allowWrites=true/);
    expect(() => validateCliArgs(args, true)).not.toThrow();
  }
});

test("validateCliArgs allows read-only organize previews when allowWrites is false", () => {
  expect(() =>
    validateCliArgs(["organize", "--spoolman", "a.json", "--missing"], false),
  ).not.toThrow();
  expect(() =>
    validateCliArgs(["organize", "--spoolman", "a.json", "--write-locations"], false),
  ).not.toThrow();
});

test("buildSafeCliArgs omits --no-user-config for modes that forbid it", () => {
  expect(buildSafeCliArgs(["--version", "--json"])).toEqual(["--version", "--json"]);
  expect(buildSafeCliArgs(["--clear-config"])).toEqual(["--clear-config"]);
  expect(buildSafeCliArgs(["--export-settings", "out.json"])).toEqual([
    "--export-settings",
    "out.json",
  ]);
  expect(buildSafeCliArgs(["--import-settings=in.json"])).toEqual(["--import-settings=in.json"]);
  expect(buildSafeCliArgs(["--spoolman", "a.json"])).toEqual([
    "--spoolman",
    "a.json",
    "--no-user-config",
  ]);
});
