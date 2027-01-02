import { recordKey } from "@spoolsync/core/core/match";
import type { CommonSpool, LoadResult, SourceId } from "@spoolsync/core/core/model";
import { formatChanges, hasChanges, type InventoryChanges } from "@spoolsync/core/workflow";

import { formatPairArg } from "./decisions";
import type { PendingMatch } from "./json-report";
import type { createCliPlan } from "./planning";
import type { CliOutput } from "./runtime";

/** Pending possible matches in the shape reports use. */
export function pendingMatches(
  suggestions: ReturnType<typeof createCliPlan>["matches"]["suggestions"],
): PendingMatch[] {
  return suggestions.map((suggestion) => ({
    pair: [suggestion.pair[0], suggestion.pair[1]],
    answerWith: formatPairArg(suggestion.pair),
    score: suggestion.score,
    reasons: suggestion.reasons,
  }));
}

export const changeLines = (changes: InventoryChanges | undefined, output: CliOutput) => {
  if (changes && hasChanges(changes)) output.log(formatChanges(changes).join("\n"));
};

export function buildSpoolsByKey(
  loaded: ReadonlyMap<SourceId, LoadResult>,
): Map<string, CommonSpool> {
  const spoolsByKey = new Map<string, CommonSpool>();
  for (const result of loaded.values()) {
    for (const spool of result.spools) {
      spoolsByKey.set(recordKey(spool), spool);
    }
  }
  return spoolsByKey;
}
