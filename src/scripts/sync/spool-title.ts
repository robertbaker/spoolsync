import type { CommonSpool } from "@spoolsync/core/core/model";

export function spoolTitle(spool: CommonSpool): string {
  return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || "Unnamed spool";
}
