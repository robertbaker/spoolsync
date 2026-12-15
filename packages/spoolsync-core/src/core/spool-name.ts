import type { CommonSpool } from "./model";

/**
 * "Vendor Material Name" from whatever the spool has, or "" when it has none of them, so each
 * caller picks its own fallback.
 */
export function spoolName(spool: Pick<CommonSpool, "vendor" | "material" | "name">): string {
  return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ");
}
