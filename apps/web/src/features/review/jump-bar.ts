import { t } from "@spoolsync/web-shared/i18n";

export interface JumpBarState {
  /** Changes ready to apply. */
  changes: number;
  /** Services that have changes. */
  services: number;
  /** Possible matches still waiting for an answer. */
  pending: number;
}

/** The sentence the bar shows for a state; changes-only reads exactly as it always has. */
export function jumpBarSummary({ changes, services, pending }: JumpBarState): string {
  const parts: string[] = [];
  if (pending > 0) parts.push(t("sync.jump.pending", { count: pending }));
  if (changes > 0) parts.push(t("sync.jump.changes", { changes, services }));
  return parts.join(" · ");
}
