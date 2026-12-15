import type { SourceId } from "@spoolsync/core/core/model";

import { clearBulkEdits } from "../review/bulk-edit-storage";
import { clearResolutions, clearMatchDecisions } from "../review/match-decision-storage";
import { readLoadResult, clearLoadResult } from "./inventory-storage";

export function invalidateApiInventory(source: SourceId): void {
  if (readLoadResult(source)?.origin === "api") clearLoadResult(source);
  clearResolutions();
  clearBulkEdits();
  clearMatchDecisions();
}
