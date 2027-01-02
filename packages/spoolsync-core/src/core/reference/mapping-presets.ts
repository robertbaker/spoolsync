import type { ReferenceKey, ReferenceMapping } from "./mapping-types";

/**
 * Preset field aliases for the generic reference file. Header and key names are compared ignoring
 * case, spacing, punctuation and a trailing unit in brackets ("Nozzle Temp Min (C)" matches
 * `nozzle_temp_min`), so each alias only needs to be spelled once.
 */
export const GENERIC_FIELD_ALIASES: Readonly<Record<ReferenceKey, readonly string[]>> = {
  id: ["id", "uuid", "guid", "slug", "reference_id", "ref_id", "key"],
  vendor: ["vendor", "brand", "manufacturer", "maker", "producer", "company", "brand_name"],
  name: ["product_name", "product", "product_line", "line", "series", "filament_name", "filament"],
  material: ["material", "material_type", "filament_type", "type", "polymer"],
  colorName: ["color_name", "colour_name", "colorname", "color", "colour", "shade", "name"],
  colorHex: [
    "color_hex",
    "colour_hex",
    "colorhex",
    "hex",
    "hex_color",
    "hex_colour",
    "color_code",
    "rgb",
    "color",
    "colour",
  ],
  colorHexes: ["color_hexes", "colour_hexes", "hexes", "multi_color_hex", "multi_color_hexes"],
  diameter: ["diameter", "diameter_mm", "filament_diameter"],
  density: ["density", "density_g_cm3", "density_gcm3"],
  nozzleTempMin: [
    "nozzle_temp_min",
    "nozzle_min",
    "min_nozzle_temp",
    "print_temp_min",
    "min_print_temp",
    "extruder_temp_min",
    "hotend_temp_min",
    "settings_extruder_temp_min",
  ],
  nozzleTempMax: [
    "nozzle_temp_max",
    "nozzle_max",
    "max_nozzle_temp",
    "print_temp_max",
    "max_print_temp",
    "extruder_temp_max",
    "hotend_temp_max",
    "settings_extruder_temp_max",
  ],
  nozzleTempRange: [
    "nozzle_temp",
    "nozzle_temperature",
    "print_temp",
    "print_temperature",
    "extruder_temp",
    "hotend_temp",
    "nozzle_temp_range",
    "print_temp_range",
  ],
  bedTempMin: [
    "bed_temp_min",
    "bed_min",
    "min_bed_temp",
    "bed_temperature_min",
    "settings_bed_temp_min",
  ],
  bedTempMax: [
    "bed_temp_max",
    "bed_max",
    "max_bed_temp",
    "bed_temperature_max",
    "settings_bed_temp_max",
  ],
  bedTempRange: ["bed_temp", "bed_temperature", "bed_temp_range"],
  initialWeight: [
    "net_weight",
    "filament_weight",
    "initial_weight",
    "weight_net",
    "spool_net_weight",
    "weight",
    "weight_g",
    "size",
  ],
  emptySpoolWeight: [
    "empty_spool_weight",
    "spool_empty_weight",
    "spool_weight",
    "empty_weight",
    "tare",
    "spool_tare",
  ],
  price: ["price", "list_price", "msrp", "retail_price", "cost"],
  barcode: ["barcode", "upc", "ean", "ean13", "gtin", "upc_ean", "gtin13"],
  url: ["url", "link", "product_url", "product_link", "page", "website"],
  sourceUrl: ["source_url", "record_url", "reference_url"],
  imageUrl: ["image_url", "image", "photo", "photo_url", "thumbnail", "swatch_image"],
  dryingTemp: ["drying_temp", "drying_temperature", "dry_temp", "dry_temperature"],
  dryingHours: ["drying_time", "drying_hours", "dry_time", "dry_hours"],
  buyLinks: ["buy_links", "shops"],
};

export const GENERIC_MAPPING: ReferenceMapping = {
  records: "auto",
  fields: GENERIC_FIELD_ALIASES,
  weightUnit: "auto",
};

/** A mapping for a provider whose real schema is known and has been checked against its live API. */
export interface ReferencePreset {
  id: string;
  label: string;
  providerId: string;
  mapping: ReferenceMapping;
}

/**
 * Open Filament Database, after `flattenOpenFilamentDatabase` joined its tables (see ofd.ts). Only
 * what the database states is mapped; it carries no list price or product page.
 */
export const OFD_MAPPING: ReferenceMapping = {
  records: "",
  weightUnit: "g",
  fields: {
    id: ["id"],
    vendor: ["brand"],
    name: ["filament"],
    material: ["material"],
    colorName: ["variant"],
    colorHex: ["hex"],
    colorHexes: ["hexes"],
    diameter: ["diameter"],
    density: ["density"],
    nozzleTempMin: ["nozzleMin"],
    nozzleTempMax: ["nozzleMax"],
    bedTempMin: ["bedMin"],
    bedTempMax: ["bedMax"],
    initialWeight: ["weight"],
    emptySpoolWeight: ["emptySpool"],
    barcode: ["gtin"],
    sourceUrl: ["sourceUrl"],
    dryingTemp: ["dryingTemp"],
    dryingHours: ["dryingHours"],
    buyLinks: ["buyLinks"],
  },
};

/**
 * OpenPrintTag database, after `flattenOpenPrintTag` joined its YAML tables (see openprinttag.ts).
 * The database is a git repository, so it is read from a local clone through a file rather than
 * fetched. It states no list price and no empty-spool weight.
 */
export const OPENPRINTTAG_MAPPING: ReferenceMapping = {
  records: "",
  weightUnit: "g",
  fields: {
    id: ["id"],
    vendor: ["brand"],
    material: ["material"],
    colorName: ["colorName"],
    colorHex: ["hex"],
    diameter: ["diameter"],
    density: ["density"],
    nozzleTempMin: ["nozzleMin"],
    nozzleTempMax: ["nozzleMax"],
    bedTempMin: ["bedMin"],
    bedTempMax: ["bedMax"],
    initialWeight: ["weight"],
    barcode: ["gtin"],
    url: ["url"],
    sourceUrl: ["sourceUrl"],
    imageUrl: ["imageUrl"],
    dryingTemp: ["dryingTemp"],
    dryingHours: ["dryingHours"],
  },
};

/**
 * FilamentColors (https://filamentcolors.xyz/api/swatch/), a paged list of swatches. A swatch is a
 * measured color of one product, so only the brand, material, color name, hex and a product link
 * are mapped. Its filament type carries one typical hot end and bed temperature for the whole type,
 * not a range for this product, so temperatures are left out rather than presented as the
 * product's.
 */
export const FILAMENTCOLORS_MAPPING: ReferenceMapping = {
  records: "results",
  weightUnit: "g",
  fields: {
    id: ["id"],
    vendor: ["manufacturer.name"],
    material: ["filament_type.name"],
    colorName: ["color_name"],
    colorHex: ["hex_color"],
    url: ["mfr_purchase_link", "amazon_purchase_link"],
    sourceUrl: ["source_url"],
    imageUrl: ["card_img"],
  },
};

/** Presets that ship with SpoolSync. */
export const REFERENCE_PRESETS: readonly ReferencePreset[] = [
  { id: "generic", label: "Generic reference file", providerId: "file", mapping: GENERIC_MAPPING },
  {
    id: "openfilamentdatabase",
    label: "Open Filament Database",
    providerId: "openfilamentdatabase",
    mapping: OFD_MAPPING,
  },
  {
    id: "openprinttag",
    label: "OpenPrintTag database (converted file)",
    providerId: "file",
    mapping: OPENPRINTTAG_MAPPING,
  },
  {
    id: "filamentcolors",
    label: "FilamentColors",
    providerId: "filamentcolors",
    mapping: FILAMENTCOLORS_MAPPING,
  },
];
