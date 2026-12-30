import {
  normalizeAssistantSettingChanges,
  type AssistantSettingSpec,
} from "@r5industries/assistant-core";

export {
  coerceAssistantSettingValue,
  normalizeAssistantSettingChanges,
  type AssistantSettingChange,
  type AssistantSettingSpec,
  type AssistantSettingValue,
} from "@r5industries/assistant-core";

export const SPOOLSYNC_ASSISTANT_SETTINGS: readonly AssistantSettingSpec[] = Object.freeze([
  {
    id: "display.weightUnit",
    label: "Weight unit",
    section: "Preferences",
    type: "enum",
    options: ["g", "oz"],
  },
  {
    id: "display.currency",
    label: "Price currency symbol",
    section: "Preferences",
    type: "enum",
    options: [
      "none",
      "USD",
      "EUR",
      "GBP",
      "CAD",
      "AUD",
      "JPY",
      "CHF",
      "SEK",
      "NOK",
      "DKK",
      "PLN",
      "CZK",
    ],
  },
  {
    id: "display.language",
    label: "Language",
    section: "Preferences",
    type: "enum",
    options: ["en", "de", "es", "fr", "nl"],
  },
  {
    id: "inventory.lowStockPercent",
    label: "Low-stock threshold",
    section: "Preferences",
    type: "number",
    min: 5,
    max: 75,
    integer: true,
    unit: "%",
  },
  {
    id: "sync.autoFetch",
    label: "Auto-fetch on load",
    section: "Preferences",
    type: "boolean",
  },
  {
    id: "appearance.mode",
    label: "Theme mode",
    section: "Appearance",
    type: "enum",
    options: ["system", "light", "dark"],
  },
  {
    id: "assistant.showFab",
    label: "Floating assistant button",
    section: "Assistant",
    type: "boolean",
  },
]);

export function describeAssistantSettingChanges(
  catalog: readonly AssistantSettingSpec[],
  args: unknown,
): string {
  const checked = normalizeAssistantSettingChanges(catalog, args);
  if (!checked.ok) return `Change settings (${checked.error})`;
  return `Change settings: ${checked.changes
    .map(({ spec, value }) => `${spec.label} → ${spec.unit ? `${value}${spec.unit}` : value}`)
    .join("; ")}`;
}
