import type {
  MapField,
  MappingCheck,
  MappingProblem,
  MapWeightUnit,
} from "@spoolsync/core/import-mapper/fields";

import { tr } from "../../i18n";

/**
 * Files the column mapper can read: delimited text and JSON. Spreadsheets and archives are not
 * offered.
 */
export const isMappableFile = (name: string): boolean => /\.(csv|tsv|txt|json)$/i.test(name.trim());

/** A SpoolSync field's name in the current language. */
export const mapFieldLabel = (field: MapField): string => tr(`map.field.${field}`);

/** A weight unit's name in the current language. */
export const weightUnitLabel = (unit: MapWeightUnit): string => tr(`map.unit.${unit}`);

/** The problem text for one validation result. */
export function describeMappingProblem(problem: MappingProblem): string {
  switch (problem.kind) {
    case "identity":
      return tr("map.err.identity");
    case "missing":
      return tr("map.err.missing", { header: problem.header ?? "" });
    case "duplicate": {
      const [first, second] = problem.fields ?? [];
      return tr("map.err.duplicate", {
        header: problem.header ?? "",
        first: first ? mapFieldLabel(first) : "",
        second: second ? mapFieldLabel(second) : "",
      });
    }
  }
}

export function describeMappingNote(note: MappingCheck["notes"][number]): string {
  return note === "no-weight" ? tr("map.warn.noWeight") : tr("map.warn.bothWeights");
}

/** `my sheet.csv` becomes `my_sheet-spoolman.csv`; anything unsafe in a filename is replaced. */
export function convertedFilename(sourceName: string): string {
  const base = sourceName
    .replace(/\.[^.]*$/, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, 60);
  return `${base || "inventory"}-spoolman.csv`;
}
