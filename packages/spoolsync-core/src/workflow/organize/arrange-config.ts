export const ARRANGE_GROUPINGS = [
  "material-finish",
  "base-material",
  "exact-material",
  "brand",
  "none",
] as const;

export type ArrangeGrouping = (typeof ARRANGE_GROUPINGS)[number];

export const ARRANGE_SORT_KEYS = [
  "material-popular",
  "material-az",
  "color",
  "brand",
  "weight-asc",
  "weight-desc",
] as const;

export type ArrangeSortKey = (typeof ARRANGE_SORT_KEYS)[number];

export interface ArrangeConfig {
  grouping: ArrangeGrouping;
  sortBy: readonly ArrangeSortKey[];
  neutralsBack?: boolean;
  smallSpoolsToBins?: boolean;
}

export const ARRANGE_STRATEGIES = [
  "material-color",
  "material-az",
  "color-material",
  "brand-material",
  "weight-asc",
  "weight-desc",
] as const;

export type ArrangeStrategy = (typeof ARRANGE_STRATEGIES)[number];

export const ARRANGE_PRESETS: Record<ArrangeStrategy, ArrangeConfig> = {
  "material-color": {
    grouping: "material-finish",
    sortBy: ["material-popular", "color", "brand"],
  },
  "material-az": {
    grouping: "material-finish",
    sortBy: ["material-az", "color", "brand"],
  },
  "color-material": {
    grouping: "none",
    sortBy: ["color", "material-az", "brand"],
  },
  "brand-material": {
    grouping: "material-finish",
    sortBy: ["brand", "material-az", "color"],
  },
  "weight-asc": {
    grouping: "material-finish",
    sortBy: ["weight-asc", "material-az", "color"],
  },
  "weight-desc": {
    grouping: "material-finish",
    sortBy: ["weight-desc", "material-az", "color"],
  },
};

export const DEFAULT_ARRANGE_CONFIG: ArrangeConfig = ARRANGE_PRESETS["material-color"];

export interface ArrangeOptions {
  /** When true, depleted spools (`remainingWeight <= 0`) are left unplaced. */
  skipEmpty?: boolean;
  /** When true (default), spools confirmed in place do not move. */
  keepPlaced?: boolean;
  /** Preset sorting order used when `grouping`/`sortBy` are omitted (default `"material-color"`). */
  strategy?: ArrangeStrategy;
  /** Custom row grouping rule (overrides `strategy` and `state.arrangeConfig`). */
  grouping?: ArrangeGrouping;
  /** Custom ordered sort keys (overrides `strategy` and `state.arrangeConfig`). */
  sortBy?: readonly ArrangeSortKey[];
  /** When true, White/Black/Gray standard spools go after colorful spools into back rows. */
  neutralsBack?: boolean;
  /** When true, spools with initialWeight <= 250g are placed in totes/bins only (never shelves). */
  smallSpoolsToBins?: boolean;
}
