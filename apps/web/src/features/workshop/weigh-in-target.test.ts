import { beforeEach, expect, test } from "bun:test";

import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
import { makeSpool } from "@spoolsync/core/core/testing";
import { stageWeighIn, weighInTarget } from "@spoolsync/core/workflow";

import { createSyncSession } from "../review/create-sync-session";
import { convertTypedWeight, weightInputValue } from "./weight-input";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

const inventory = (source: SourceId, spools: LoadResult["spools"]): LoadResult => ({
  source,
  spools,
  warnings: [],
  loadedAt: "2026-12-11T12:00:00.000Z",
});

test("a weigh-in target carries the group and the first recorded weights", () => {
  const spool = makeSpool("spoolman", "7", {
    remainingWeight: 600,
    initialWeight: 1000,
    emptySpoolWeight: 190,
  });
  const session = createSyncSession(new Map([["spoolman", inventory("spoolman", [spool])]]));
  const target = weighInTarget(session, "spoolman:7");
  expect(target).not.toBeNull();
  expect(target!.spool).toBe(spool);
  expect(target!.groupId).not.toBeNull();
  expect(target!.canStage).toBe(true);
  expect(target!.recordedEmpty).toBe(190);
  expect(target!.initial).toBe(1000);
  expect(weighInTarget(session, "spoolman:404")).toBeNull();
});

test("staging a weighed weight adds a bulk edit to the spool's group once", () => {
  const spool = makeSpool("spoolman", "7", { remainingWeight: 600, initialWeight: 1000 });
  const session = createSyncSession(new Map([["spoolman", inventory("spoolman", [spool])]]));
  const target = weighInTarget(session, "spoolman:7")!;
  expect(stageWeighIn(session, target, 412.5)).toBe(true);
  expect(session.bulkEdits().get(target.groupId!)).toMatchObject({ remainingWeight: 412.5 });
  expect(stageWeighIn(session, target, 412.5)).toBe(false);
  expect(stageWeighIn(session, target, -1)).toBe(false);
  expect(stageWeighIn(session, { ...target, canStage: false }, 300)).toBe(false);
});

test("typed weights convert between grams and ounces", () => {
  expect(weightInputValue(250, "g")).toBe("250");
  expect(weightInputValue(250, "oz")).toBe("8.82");
  expect(convertTypedWeight("250", "g", "oz")).toBe("8.82");
  expect(convertTypedWeight("abc", "g", "oz")).toBe("abc");
  expect(convertTypedWeight("", "g", "oz")).toBe("");
});
