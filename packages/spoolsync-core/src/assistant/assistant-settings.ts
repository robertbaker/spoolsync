export interface AssistantSettingSpec {
  id: string;
  label: string;
  section: string;
  type: "boolean" | "number" | "enum";
  options?: readonly string[];
  min?: number;
  max?: number;
  /** Whole numbers only; the app stores nothing for a fraction. */
  integer?: boolean;
  unit?: string;
}

export type AssistantSettingValue = boolean | number | string;

export interface AssistantSettingChange {
  spec: AssistantSettingSpec;
  value: AssistantSettingValue;
}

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

export function coerceAssistantSettingValue(
  spec: AssistantSettingSpec,
  raw: unknown,
): { ok: true; value: AssistantSettingValue } | { ok: false; error: string } {
  switch (spec.type) {
    case "boolean": {
      if (typeof raw === "boolean") return { ok: true, value: raw };
      const text = String(raw ?? "")
        .trim()
        .toLowerCase();
      if (["true", "on", "yes", "1", "enabled"].includes(text)) return { ok: true, value: true };
      if (["false", "off", "no", "0", "disabled"].includes(text)) return { ok: true, value: false };
      return { ok: false, error: `${spec.id} takes true or false.` };
    }
    case "number": {
      const n = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
      if (typeof n !== "number" || !Number.isFinite(n)) {
        return { ok: false, error: `${spec.id} takes a number.` };
      }
      if (spec.integer && !Number.isInteger(n)) {
        return { ok: false, error: `${spec.id} takes a whole number.` };
      }
      if ((spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) {
        return {
          ok: false,
          error: `${spec.id} must be between ${spec.min ?? "-∞"} and ${spec.max ?? "∞"}.`,
        };
      }
      return { ok: true, value: n };
    }
    case "enum": {
      const text = String(raw ?? "").trim();
      const match = spec.options?.find((option) => option.toLowerCase() === text.toLowerCase());
      return match
        ? { ok: true, value: match }
        : {
            ok: false,
            error: `${spec.id} must be one of: ${(spec.options ?? []).join(", ")}.`,
          };
    }
  }
}

export function normalizeAssistantSettingChanges(
  catalog: readonly AssistantSettingSpec[],
  args: unknown,
): { ok: true; changes: AssistantSettingChange[] } | { ok: false; error: string } {
  const raw = (
    args && typeof args === "object" ? (args as Record<string, unknown>).changes : null
  ) as unknown[] | null;
  if (!Array.isArray(raw) || !raw.length) {
    return {
      ok: false,
      error: "Give changes as [{ id, value }]. Call list_settings for ids.",
    };
  }
  if (raw.length > 20) return { ok: false, error: "At most 20 setting changes at once." };
  const byId = new Map(catalog.map((spec) => [spec.id, spec]));
  const changes: AssistantSettingChange[] = [];
  for (const entry of raw) {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const spec = byId.get(String(item.id ?? ""));
    if (!spec) {
      return {
        ok: false,
        error: `Unknown setting ${String(item.id)}. Call list_settings for valid ids.`,
      };
    }
    const coerced = coerceAssistantSettingValue(spec, item.value);
    if (!coerced.ok) return coerced;
    changes.push({ spec, value: coerced.value });
  }
  return { ok: true, changes };
}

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
