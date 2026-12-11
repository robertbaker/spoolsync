import { strictValuesEqual } from "../../core/comparison/record-edits";
import {
  COMPARABLE_FIELDS,
  type CommonSpool,
  type ComparableField,
  type FieldChange,
} from "../../core/model";
import { FILAMENT_FIELDS } from "./filament-policy";
import type { SpoolParameters } from "./schema";

const spoolFields = {
  location: ["location"],
  price: ["price"],
  initial_weight: ["initialWeight", "remainingWeight"],
  remaining_weight: ["remainingWeight"],
  spool_weight: ["emptySpoolWeight"],
  comment: ["comment"],
  archived: ["archived"],
  lot_nr: ["lotNr"],
  diameter: ["diameter"],
} satisfies Partial<Record<keyof SpoolParameters, readonly ComparableField[]>>;

/** Only inspect fields affected by acknowledged operations, using the service's normalized values. */
export function confirmedSpoolFields(
  before: CommonSpool,
  after: CommonSpool,
  patch: Partial<SpoolParameters> | undefined,
  filamentWritten: boolean,
  vendorRenamed: boolean,
): FieldChange[] {
  const fields = new Set<ComparableField>(filamentWritten ? FILAMENT_FIELDS : []);
  if (vendorRenamed) fields.add("vendor");
  if (patch) {
    for (const [parameter, mapped] of Object.entries(spoolFields)) {
      if (parameter in patch) for (const field of mapped) fields.add(field);
    }
    if (patch.extra && "spoolstock_purchased_on" in patch.extra) fields.add("purchasedOn");
  }
  return COMPARABLE_FIELDS.filter(
    (field) => fields.has(field) && !strictValuesEqual(before[field], after[field]),
  ).map((field) => ({ field, from: before[field], to: after[field] }));
}
