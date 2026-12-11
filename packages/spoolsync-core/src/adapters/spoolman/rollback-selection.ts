import type { PlannedUpdate } from "../../core/compare";

/** Spoolman derives remaining weight from full and used weight and can clamp it implicitly. */
export function rollbackWeightConflict({ changes, spool }: PlannedUpdate): string | undefined {
  const full = changes.find(({ field }) => field === "initialWeight");
  const remaining = changes.find(({ field }) => field === "remainingWeight");
  if (!full && !remaining) return undefined;
  const fullWeight = full ? full.to : spool.initialWeight;
  const remainingWeight = remaining ? remaining.to : spool.remainingWeight;
  if (typeof fullWeight !== "number" || fullWeight <= 0) {
    if (remaining || spool.remainingWeight !== null) {
      return "The selected weights require a positive full weight to preserve the remaining weight.";
    }
  } else if (typeof remainingWeight !== "number" || remainingWeight > fullWeight) {
    return remaining
      ? "The selected remaining weight exceeds the full weight."
      : "Restoring this full weight would also change the remaining weight. Review both weight fields.";
  }
  return undefined;
}
