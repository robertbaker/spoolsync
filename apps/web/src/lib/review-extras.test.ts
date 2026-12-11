import { expect, test } from "bun:test";

import { buildPlan, changeParts, type PlannedChange } from "@spoolsync/core/core/compare";
import { matchSpools } from "@spoolsync/core/core/match";
import type { CommonSpool, LoadResult, SourceId } from "@spoolsync/core/core/model";
import { makeSpool } from "@spoolsync/core/core/testing";

import {
  addMissingTo,
  answersSummary,
  appSampleLink,
  bulkAnswerLabel,
  fileDownloadSources,
  planCliCommand,
  planSummaryText,
  takeLowestRemaining,
  takeSourceValues,
} from "./review-extras";

const snapshot = (
  source: SourceId,
  spools: CommonSpool[],
  origin?: "api" | "file",
): LoadResult => ({
  source,
  spools,
  warnings: [],
  loadedAt: "now",
  ...(origin ? { origin } : {}),
});

function linkedPair() {
  const spools = [
    makeSpool("spoolman", "1", { remainingWeight: 500 }),
    makeSpool("spoolio", "a", { crossIds: { spoolmanId: 1 }, remainingWeight: 600 }),
  ];
  return matchSpools(spools, { confirmed: [], rejected: [] });
}

test("the demo link opens the app's load route with the sample flag", () => {
  expect(appSampleLink("https://app.spoolsync.com")).toBe(
    "https://app.spoolsync.com/#/load?sample=1",
  );
  expect(appSampleLink("http://127.0.0.1:4325/")).toBe("http://127.0.0.1:4325/#/load?sample=1");
});

test("answer counts and bulk labels read naturally", () => {
  expect(answersSummary(1, 0)).toContain("answered 1 possible match (1 same, 0 different)");
  expect(answersSummary(2, 1)).toContain("answered 3 possible matches");
  expect(bulkAnswerLabel(true, 4, false)).toBe("All 4 are the same spool");
  expect(bulkAnswerLabel(false, 4, false)).toBe("All 4 are different");
  expect(bulkAnswerLabel(true, 4, true)).toBe("Click again to confirm 4 pairs");
  expect(bulkAnswerLabel(false, 4, true)).toBe("Click again to reject 4 pairs");
});

test("the plan summary lists sources with included changes and open work", () => {
  const update = { kind: "update" } as PlannedChange;
  const create = { kind: "create" } as PlannedChange;
  expect(
    planSummaryText({
      outputs: [
        { source: "spoolman", included: [update, create] },
        { source: "spoolio", included: [] },
      ],
      unresolved: 1,
      pending: 2,
    }),
  ).toBe(
    [
      "SpoolSync plan: 2 changes",
      "- Spoolman: 1 update, 1 new",
      "1 spool has open conflicts left as they are",
      "2 possible matches still to answer",
    ].join("\n"),
  );
});

test("only file sources with included changes are downloaded, and Bambuddy only with creations", () => {
  const update = { kind: "update" } as PlannedChange;
  const create = { kind: "create" } as PlannedChange;
  expect(
    fileDownloadSources(
      [
        { source: "spoolman", included: [update] },
        { source: "spoolio", included: [update] },
        { source: "bambuddy", included: [update] },
        { source: "tigertag", included: [] },
        { source: "filameter", included: [create] },
      ],
      new Set(["spoolman"]),
    ),
  ).toEqual(["spoolio", "filameter"]);
});

test("the CLI command notes excluded changes it cannot leave out", () => {
  const { groups, suggestions, problems } = linkedPair();
  const resolutions = new Map([
    [groups[0]!.id, { values: { remainingWeight: 500 }, createIn: [] }],
  ]);
  const fullPlan = buildPlan(groups, resolutions);
  const loaded = new Map<SourceId, LoadResult>([
    ["spoolman", snapshot("spoolman", [], "api")],
    ["spoolio", snapshot("spoolio", [])],
  ]);
  const input = {
    loaded,
    match: { groups, suggestions, problems },
    resolutions,
    decisions: { confirmed: [], rejected: [] },
    fullPlan,
  };
  const included = planCliCommand({ ...input, excluded: new Set() });
  expect(included.caveats).toEqual([]);
  expect(included.text).toContain("--spoolman-url");
  expect(included.text).toContain("--resolve remainingWeight=spoolman");

  const keys = [...fullPlan.values()]
    .flat()
    .flatMap((change) => changeParts(change))
    .map((part) => part.key);
  const excluded = planCliCommand({ ...input, excluded: new Set(keys.slice(0, 1)) });
  expect(excluded.caveats[0]).toContain("1 change you excluded");
});

test("bulk resolutions take a source's values, the lowest weight, and add missing spools", () => {
  const { groups } = linkedPair();
  const group = groups[0]!;
  const draft = { values: {}, createIn: [] } as Parameters<typeof takeSourceValues>[2];
  takeSourceValues(group, "spoolio", draft);
  expect(draft.values.remainingWeight).toBe(600);
  takeLowestRemaining(group, draft);
  expect(draft.values.remainingWeight).toBe(500);

  addMissingTo(group, "filameter", draft, new Set([group.id]));
  expect(draft.createIn).toEqual([]);
  addMissingTo(group, "filameter", draft, new Set());
  addMissingTo(group, "filameter", draft, new Set());
  expect(draft.createIn).toEqual(["filameter"]);
  addMissingTo(group, "spoolman", draft, new Set());
  expect(draft.createIn).toEqual(["filameter"]);
});
