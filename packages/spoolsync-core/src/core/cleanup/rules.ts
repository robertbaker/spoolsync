import { barcode, colorHex, date } from "./format-rules";
import { diameter, price, temperature, weight } from "./measurement-rules";
import { casing, material, materialVariant, vendorAlias, whitespace } from "./text-rules";
import { CLEANUP_RULE_IDS, type CleanupRule, type CleanupRuleId } from "./types";

export {
  PRICE_WARN_ABOVE,
  STANDARD_DIAMETERS,
  WEIGHT_WARN_ABOVE,
  WEIGHT_LOOKS_LIKE_KG_BELOW,
} from "./measurement-rules";

const RULES: Record<CleanupRuleId, CleanupRule> = {
  whitespace,
  casing,
  "vendor-alias": vendorAlias,
  material,
  "material-variant": materialVariant,
  diameter,
  "color-hex": colorHex,
  price,
  weight,
  temperature,
  barcode,
  date,
};

/** All rules in run order. */
export const CLEANUP_RULES: readonly CleanupRule[] = CLEANUP_RULE_IDS.map((id) => RULES[id]);

export function ruleById(id: CleanupRuleId): CleanupRule {
  return RULES[id];
}
