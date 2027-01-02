import type { ComparableField } from "../model";
import type { CleanupConfidence, CleanupFinding, CleanupRuleOutput, CleanupStep } from "./types";

export const output = (): CleanupRuleOutput => ({ steps: [], warnings: [] });
export const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
export const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
export const quote = (value: string) =>
  `"${value.length > 40 ? `${value.slice(0, 37)}...` : value}"`;

export function step(
  out: CleanupRuleOutput,
  field: ComparableField,
  value: unknown,
  confidence: CleanupConfidence,
  reason: string,
  bundle?: string,
): void {
  const entry: CleanupStep = { field, value, confidence, reason };
  if (bundle) entry.bundle = bundle;
  out.steps.push(entry);
}

export const warn = (out: CleanupRuleOutput, field: ComparableField, message: string): void => {
  out.warnings.push({ field, message } satisfies CleanupFinding);
};
