import { describe, expect, test } from "bun:test";

import { CLEANUP_RULES, ruleById } from "./rules";
import { CLEANUP_RULE_IDS } from "./types";

describe("cleanup rule registry", () => {
  test("runs each registered rule in the declared order", () => {
    expect(CLEANUP_RULES.map((rule) => rule.id)).toEqual([...CLEANUP_RULE_IDS]);
    for (const rule of CLEANUP_RULES) expect(ruleById(rule.id)).toBe(rule);
  });
});
