import { hasColorProblem, needsChoice } from "./analyze";
import type { ReferenceItem } from "./types";

export const REFERENCE_FILTERS = [
  "all",
  "missing",
  "differs",
  "color",
  "ambiguous",
  "unmatched",
] as const;
export type ReferenceFilter = (typeof REFERENCE_FILTERS)[number];

/** A color worth a second look: a clear mismatch or a close call. */
export const hasColorFlag = (item: ReferenceItem): boolean =>
  hasColorProblem(item) || item.color?.verdict === "close";

/**
 * Whether a spool has anything to show: a proposal, a difference, a color flag, or a choice to
 * make.
 */
export const isNotable = (item: ReferenceItem): boolean =>
  item.proposals.length > 0 ||
  item.diffs.some((diff) => diff.status !== "same") ||
  hasColorFlag(item) ||
  needsChoice(item);

export function passesReferenceFilter(item: ReferenceItem, filter: ReferenceFilter): boolean {
  switch (filter) {
    case "missing":
      return item.diffs.some((diff) => diff.status === "missing");
    case "differs":
      return item.diffs.some((diff) => diff.status === "differs");
    case "color":
      return hasColorFlag(item);
    case "ambiguous":
      return needsChoice(item);
    case "unmatched":
      return item.match.status === "none";
    default:
      return isNotable(item);
  }
}
