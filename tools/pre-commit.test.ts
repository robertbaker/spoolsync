import { expect, test } from "bun:test";

import { batches, MAX_ARGUMENT_CHARS } from "./pre-commit";

test("a large commit is split into commands that each fit, keeping every file in order", () => {
  const files = Array.from(
    { length: 500 },
    (_, index) => `apps/web/src/lib/some-module-${index}.ts`,
  );
  const groups = batches(files);
  expect(groups.length).toBeGreaterThan(1);
  expect(groups.flat()).toEqual(files);
  for (const group of groups)
    expect(group.join(" ").length).toBeLessThanOrEqual(MAX_ARGUMENT_CHARS);
});

test("no files means no command, and an over-long path still runs on its own", () => {
  expect(batches([])).toEqual([]);
  expect(batches(["a".repeat(20), "b"], 10)).toEqual([["a".repeat(20)], ["b"]]);
});
