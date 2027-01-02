import type { WeightUnit } from "../../core/weight-units";

export const NO_MATERIAL = "No material";
export const NO_BRAND = "No brand";

export interface ReportRow {
  label: string;
  spools: number;
  remainingGrams: number;
  /** Sum of the full weights of the spools that have one. */
  fullGrams: number;
  /** Sum of purchase prices recorded for the group, or `null` when none has a price. */
  spend: number | null;
}

export interface LowRow {
  label: string;
  brand: string;
  service: string;
  remainingGrams: number | null;
  /** Share of the full weight left, 0 to 100, or `null` when the full weight is unknown. */
  percent: number | null;
  location: string | null;
}

export interface InventoryReport {
  generatedAt: string;
  /** Names of the services the loaded spools came from. */
  services: string[];
  spools: number;
  /** Archived spools left out (or counted, when asked to include them). */
  archived: number;
  includesArchived: boolean;
  remainingGrams: number;
  fullGrams: number;
  /** Spools whose remaining weight is not recorded. */
  unknownWeights: number;
  /** Remaining over full weight for spools that have both, 0 to 100. */
  percentLeft: number | null;
  /** Total of purchase prices as recorded, with no currency conversion. */
  spend: number | null;
  pricedSpools: number;
  /** Price scaled by how much is left, for spools with a price, a full weight and a weight. */
  valueRemaining: number | null;
  byMaterial: ReportRow[];
  byBrand: ReportRow[];
  low: LowRow[];
}

export interface ReportOptions {
  includeArchived?: boolean;
}

/** How numbers are written: injected so the report follows the visitor's units and currency. */
export interface ReportFormat {
  unit: WeightUnit;
  weight(grams: number | null | undefined): string;
  money(amount: number): string;
}
