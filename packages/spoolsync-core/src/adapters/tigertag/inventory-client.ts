import type { TigertagRack, TtagRecord } from "./schema";

/** Inventory operations used by the workflow, independent of HTTP and authentication. */
export interface TigertagInventoryClient {
  readonly uid: string;
  listInventory(): Promise<TtagRecord[]>;
  listRacks?(): Promise<TigertagRack[]>;
  writeDocument(
    docId: string,
    fields: Record<string, unknown>,
    options?: {
      create?: boolean;
      expectedUpdateTime?: string;
      expectedFields?: Record<string, unknown>;
    },
  ): Promise<void>;
}
