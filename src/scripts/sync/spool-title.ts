import type { CommonSpool } from "@spoolsync/core/core/model";
import { spoolName } from "@spoolsync/core/core/spool-name";

export function spoolTitle(spool: CommonSpool): string {
  return spoolName(spool) || "Unnamed spool";
}
