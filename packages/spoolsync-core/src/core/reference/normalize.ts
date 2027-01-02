import { formatMaterial, nameMentions, parseMaterial } from "../cleanup/materials";
import { normalizeBarcode } from "../cleanup/numbers";
import { sanitizeBuyLinks } from "./cache";
import { pick, text } from "./cell-values";
import { readColors } from "./color-cells";
import { contentId } from "./content-id";
import { readPath, type ReferenceMapping } from "./mapping";
import { readMeasurements } from "./measurement-cells";
import type { ReferenceFilament } from "./types";

export { hexFromCell } from "./color-cells";
export { parseTemperatureRange } from "./measurement-cells";

export interface RecordContext {
  providerId: string;
  providerLabel: string;
  attribution: string;
  license: string | null;
}

export interface NormalizedRecord {
  filament: ReferenceFilament | null;
  /** Problems with the record: values dropped as unreadable or out of range. */
  warnings: string[];
}

function httpsUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Turns one provider or file record into a `ReferenceFilament`. Values that cannot be read are left
 * empty with a warning, never guessed; a record with neither a brand nor a barcode, or with nothing
 * to describe the filament, is skipped.
 */
export function normalizeReferenceRecord(
  record: unknown,
  mapping: ReferenceMapping,
  context: RecordContext,
): NormalizedRecord {
  const warnings: string[] = [];
  if (record === null || typeof record !== "object" || Array.isArray(record))
    return { filament: null, warnings: ["Not an object."] };

  const vendor = text(pick(record, mapping, "vendor"));
  let productName = text(pick(record, mapping, "name"));

  const { colorName, colorHex, colorHexes } = readColors(record, mapping);

  let material: string | null = null;
  const rawMaterial = text(pick(record, mapping, "material"));
  if (rawMaterial) {
    const parsed = parseMaterial(rawMaterial);
    if (parsed) {
      material = formatMaterial(parsed, false);
      // A finish ("Silk") belongs to the product, not the polymer; keep it where matching sees it.
      const missing = parsed.variants.filter(
        (variant) => !productName || !nameMentions(productName, variant),
      );
      if (missing.length) productName = [...missing, productName].filter(Boolean).join(" ");
    } else material = rawMaterial;
  }

  const barcodeRaw = text(pick(record, mapping, "barcode"));
  const barcode = barcodeRaw ? normalizeBarcode(barcodeRaw) : null;
  if (barcodeRaw && !barcode)
    warnings.push(`Barcode ${JSON.stringify(barcodeRaw)} was not usable.`);

  if (!vendor && !barcode)
    return {
      filament: null,
      warnings: [...warnings, "No brand or barcode, so it cannot be matched."],
    };
  if (!productName && !colorName && !colorHex && !material)
    return {
      filament: null,
      warnings: [...warnings, `${vendor ?? barcode} has nothing that describes a filament.`],
    };

  const {
    diameter,
    density,
    nozzleTempMin,
    nozzleTempMax,
    bedTempMin,
    bedTempMax,
    initialWeight,
    emptySpoolWeight,
    price,
    dryingTemp,
    dryingHours,
  } = readMeasurements(record, mapping, warnings);

  const idRaw = text(pick(record, mapping, "id"));
  const id =
    idRaw ??
    `${context.providerId}:${contentId([vendor, productName, material, colorName, colorHex, barcode, diameter, initialWeight])}`;

  return {
    filament: {
      id,
      providerId: context.providerId,
      providerLabel: context.providerLabel,
      vendor,
      name: productName,
      material,
      colorName,
      colorHex,
      colorHexes,
      diameter,
      density,
      nozzleTempMin,
      nozzleTempMax,
      bedTempMin,
      bedTempMax,
      initialWeight,
      emptySpoolWeight,
      price,
      barcode,
      url: httpsUrl(text(pick(record, mapping, "url"))),
      sourceUrl: httpsUrl(text(pick(record, mapping, "sourceUrl"))),
      imageUrl: httpsUrl(text(pick(record, mapping, "imageUrl"))),
      dryingTemp,
      dryingHours,
      buyLinks: sanitizeBuyLinks(
        (mapping.fields.buyLinks ?? []).map((path) => readPath(record, path)).find(Array.isArray),
      ),
      attribution: context.attribution,
      license: context.license,
    },
    warnings,
  };
}

export interface NormalizedBatch {
  filaments: ReferenceFilament[];
  warnings: string[];
  skipped: number;
}

/**
 * Normalizes many records. Ids are made unique (a repeated id gets `#2`, `#3`, ...) so two rows
 * never share a choice, and the order of the input is kept.
 */
export function normalizeReferenceRecords(
  records: readonly unknown[],
  mapping: ReferenceMapping,
  context: RecordContext,
  /** Row numbers start here, for messages (a CSV file's first data row is 2). */
  firstPosition = 1,
): NormalizedBatch {
  const filaments: ReferenceFilament[] = [];
  const warnings: string[] = [];
  const usedIds = new Set<string>();
  const nextSuffix = new Map<string, number>();
  let skipped = 0;
  records.forEach((record, index) => {
    const result = normalizeReferenceRecord(record, mapping, context);
    warnings.push(
      ...result.warnings.map((warning) => `Record ${firstPosition + index}: ${warning}`),
    );
    if (!result.filament) {
      skipped += 1;
      return;
    }
    const baseId = result.filament.id;
    let candidate = baseId;
    if (usedIds.has(candidate)) {
      let suffix = nextSuffix.get(baseId) ?? 2;
      candidate = `${baseId}#${suffix}`;
      while (usedIds.has(candidate)) {
        suffix += 1;
        candidate = `${baseId}#${suffix}`;
      }
      nextSuffix.set(baseId, suffix + 1);
    } else {
      nextSuffix.set(baseId, 2);
    }
    usedIds.add(candidate);
    filaments.push(candidate === baseId ? result.filament : { ...result.filament, id: candidate });
  });
  return { filaments, warnings, skipped };
}
