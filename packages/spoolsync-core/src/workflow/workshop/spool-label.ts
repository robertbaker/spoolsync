import type { CommonSpool } from "../../core/model";

/**
 * What a label's QR code holds: the service and the spool's id in that service (`spoolman:12`). No
 * names, weights, URLs, or credentials, so a scanned label reveals nothing by itself.
 */
export function qrPayload(spool: Pick<CommonSpool, "source" | "sourceId">): string {
  return `${spool.source}:${spool.sourceId}`;
}

/** Splits a payload back into its service and id, or `null` when it is not one of ours. */
export function parseQrPayload(text: string): { source: string; sourceId: string } | null {
  const index = text.indexOf(":");
  if (index <= 0 || index === text.length - 1) return null;
  return { source: text.slice(0, index), sourceId: text.slice(index + 1) };
}
