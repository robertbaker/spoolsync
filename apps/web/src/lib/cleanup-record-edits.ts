import { recordEditsFromAccepted, type AcceptedCleanup } from "@spoolsync/core/core/cleanup";
import type { RecordEdits } from "@spoolsync/core/core/compare";
import { allSpools, type LoadResult } from "@spoolsync/core/core/model";
import {
  mergeRecordEdits,
  referenceEditsFromAccepted,
  type AcceptedReference,
} from "@spoolsync/core/core/reference";

import { loadAcceptedCleanups } from "~/lib/browser/storage/cleanup";
import { loadAcceptedReferences } from "~/lib/browser/storage/reference";

/** Where the cleanups and reference changes accepted on the Health screen are read from. */
export interface AcceptedEditSources {
  cleanups(): AcceptedCleanup[];
  references(): AcceptedReference[];
}

/** This tab's session storage, shared with the website's Load page format. */
export const browserAcceptedEdits: AcceptedEditSources = {
  cleanups: loadAcceptedCleanups,
  references: loadAcceptedReferences,
};

export interface AcceptedRecordEdits {
  /** Field values by record key, ready for `planSync`'s last argument. */
  edits: RecordEdits;
  /** Fields planned from accepted cleanups. */
  cleanup: number;
  /** Fields planned from accepted reference data. */
  reference: number;
  /** Accepted entries left out because their spool is gone, changed, or cannot take the field. */
  dropped: number;
}

const countFields = (edits: RecordEdits) =>
  edits.values().reduce((sum, edit) => sum + Object.keys(edit).length, 0);

/**
 * The accepted cleanups and reference changes as record edits for the Sync plan, checked against
 * the inventories loaded now, as the website's Sync page does. Reference values are applied after
 * cleanups: the person picked them from a catalog they chose.
 */
export function acceptedRecordEdits(
  inventories: Iterable<LoadResult>,
  sources: AcceptedEditSources = browserAcceptedEdits,
): AcceptedRecordEdits {
  const spools = allSpools(inventories);
  const cleanup = recordEditsFromAccepted(sources.cleanups(), spools);
  const reference = referenceEditsFromAccepted(sources.references(), spools);
  return {
    edits: mergeRecordEdits(cleanup.edits, reference.edits),
    cleanup: countFields(cleanup.edits),
    reference: countFields(reference.edits),
    dropped: cleanup.dropped + reference.dropped,
  };
}
