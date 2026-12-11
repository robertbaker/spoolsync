import type { SpoolmanClient } from "./client";

/** Only the operations required to apply a plan; HTTP transport remains a client concern. */
export interface SpoolmanWriteClient extends Pick<
  SpoolmanClient,
  | "info"
  | "ensureExtraFields"
  | "listVendors"
  | "listFilaments"
  | "listSpools"
  | "createVendor"
  | "updateVendor"
  | "createFilament"
  | "updateFilament"
  | "createSpool"
  | "updateSpool"
> {
  getSpool?: SpoolmanClient["getSpool"];
}
