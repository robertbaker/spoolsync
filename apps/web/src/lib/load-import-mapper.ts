import type {
  MapField,
  MappingCheck,
  MappingProblem,
  MapWeightUnit,
} from "@spoolsync/core/import-mapper/fields";

/**
 * Files the column mapper can read: delimited text and JSON. Spreadsheets and archives are not
 * offered.
 */
export const isMappableFile = (name: string): boolean => /\.(csv|tsv|txt|json)$/i.test(name.trim());

export const MAP_FIELD_LABELS: Record<MapField, string> = {
  vendor: "Brand",
  material: "Material",
  name: "Color name",
  color: "Color (hex)",
  remainingWeight: "Remaining weight",
  usedWeight: "Used weight",
  initialWeight: "Full spool weight (net)",
  emptySpoolWeight: "Empty spool weight",
  price: "Price",
  location: "Location",
  lotNr: "Lot or batch",
  comment: "Notes",
  archived: "Archived or finished",
  diameter: "Diameter (mm)",
  density: "Density (g/cm3)",
  articleNumber: "Article number or barcode",
};

export const WEIGHT_UNIT_LABELS: Record<MapWeightUnit, string> = {
  g: "grams (g)",
  kg: "kilograms (kg)",
  oz: "ounces (oz)",
  lb: "pounds (lb)",
};

/** The problem text for one validation result. */
export function describeMappingProblem(problem: MappingProblem): string {
  switch (problem.kind) {
    case "identity":
      return "Map at least a brand, material, or name column.";
    case "missing":
      return `The column "${problem.header ?? ""}" is not in this file.`;
    case "duplicate": {
      const [first, second] = problem.fields ?? [];
      return `The column "${problem.header ?? ""}" is used for both ${first ? MAP_FIELD_LABELS[first] : "one field"} and ${second ? MAP_FIELD_LABELS[second] : "another"}.`;
    }
  }
}

export function describeMappingNote(note: MappingCheck["notes"][number]): string {
  return note === "no-weight"
    ? "No weight column is mapped, so every spool will load with an unknown remaining weight."
    : "Both remaining and used weight are mapped. Remaining weight is used when a row has both.";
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
