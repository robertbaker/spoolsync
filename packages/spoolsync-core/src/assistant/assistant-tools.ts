import type { AssistantToolCall } from "./assistant-model";

export type AssistantToolEffect = "read" | "write";

export interface AssistantToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  effect: AssistantToolEffect;
}

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const int = (description: string) => ({ type: "integer", description });
const bool = (description: string) => ({ type: "boolean", description });
const strList = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});
const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
});

export const ASSISTANT_APP_ROUTES = [
  "inventory",
  "insights",
  "load",
  "review",
  "apply",
  "tools",
  "workshop",
  "organize",
  "share",
  "settings",
] as const;

export type AssistantAppRoute = (typeof ASSISTANT_APP_ROUTES)[number];

export const ASSISTANT_TOOLS: readonly AssistantToolSpec[] = Object.freeze([
  {
    name: "get_status",
    description:
      "Overview of the SpoolSync web app: active route, loaded sources and spool counts, health issue count, staged health fixes, and pending sync review counts.",
    parameters: object({}),
    effect: "read",
  },
  {
    name: "list_spools",
    description:
      "Search and filter loaded spools by text (brand, material, color, notes, location, or ID), source, material, brand, or low-stock status.",
    parameters: object({
      query: str("Text that must appear in brand, material, color, notes, location, or ID."),
      source: str("Filter to one source id (e.g. 'spoolman', 'bambuddy', 'filamentdb')."),
      material: str("Filter by material (e.g. 'PLA', 'PETG', 'ABS')."),
      brand: str("Filter by brand name."),
      lowStockOnly: bool("Only return spools at or below the low-stock threshold."),
      limit: int("Maximum number of spools to return (default 30, max 100)."),
    }),
    effect: "read",
  },
  {
    name: "inventory_stats",
    description:
      "Inventory totals and breakdowns by material, brand, source, or location. Linked records count as one physical spool. Source grouping uses the record that supplies the spool's weight. Always use this for sums, counts, and weights instead of adding numbers yourself.",
    parameters: object({
      groupBy: {
        type: "string",
        enum: ["material", "brand", "source", "location"],
        description: "How to break down remaining weight and spool counts.",
      },
    }),
    effect: "read",
  },
  {
    name: "health_report",
    description:
      "Run SpoolSync's inventory health check on loaded sources to list data issues (missing weight, color, brand, material, location, or invalid weights) and affected spools.",
    parameters: object({
      issue: str(
        "Optional health issue id to filter by (e.g. 'missing-weight', 'missing-color', 'missing-vendor', 'missing-material', 'missing-location', 'negative-weight', 'invalid-number', 'over-initial').",
      ),
      limit: int("Max affected spools to return per report (default 25, max 100)."),
    }),
    effect: "read",
  },
  {
    name: "reorder_list",
    description:
      "List spools that are at or below the configured low-stock threshold and may need reordering.",
    parameters: object({
      limit: int("Maximum rows to return (default 30, max 100)."),
    }),
    effect: "read",
  },
  {
    name: "find_duplicates",
    description: "Find potential duplicate spools across or within loaded inventory sources.",
    parameters: object({
      limit: int("Maximum duplicate groups to return (default 20, max 50)."),
    }),
    effect: "read",
  },
  {
    name: "sync_review_status",
    description:
      "Summarize pending match suggestions and unresolved field conflicts when two or more inventory sources are loaded.",
    parameters: object({}),
    effect: "read",
  },
  {
    name: "get_organize_summary",
    description:
      "Summarize Organize shelf capacity, storage units, and spool placement progress (placed, missing, pending, unplaced, and planned moves).",
    parameters: object({}),
    effect: "read",
  },
  {
    name: "list_organize_spools",
    description:
      "List spools with their Organize shelf target, current location, move status, and check-off status, filtered by status or search query.",
    parameters: object({
      status: {
        type: "string",
        enum: ["all", "pending", "placed", "missing", "moves", "unplaced"],
        description: "Filter by organize status (default 'all').",
      },
      query: str(
        "Search text that must appear in brand, material, name, color, ID, or target location.",
      ),
      limit: int("Maximum number of spools to return (default 30, max 100)."),
    }),
    effect: "read",
  },
  {
    name: "suggest_organize_spot",
    description:
      "Suggest an ideal shelf/bin spot for a specific spool using SpoolSync's placement rules, or list open shelf slots without modifying saved state.",
    parameters: object({
      spoolKey: str("Optional spool key in 'source:id' format to suggest a specific spot for."),
      limit: int("Maximum open slots to return when listing open spots (default 10, max 30)."),
    }),
    effect: "read",
  },
  {
    name: "move_organize_spool",
    description:
      "Assign or move a spool to a target shelf/bin location in Organize and save the updated Organize state.",
    parameters: object(
      {
        spoolKey: str("Spool key in 'source:id' format."),
        location: str("Target shelf or bin location (empty string to clear)."),
      },
      ["spoolKey", "location"],
    ),
    effect: "write",
  },
  {
    name: "decide_organize_spool",
    description:
      "Mark a spool as 'placed' or 'missing' in Organize and save the updated Organize state.",
    parameters: object(
      {
        spoolKey: str("Spool key in 'source:id' format."),
        status: {
          type: "string",
          enum: ["placed", "missing"],
          description: "Organize check-off status for the spool.",
        },
      },
      ["spoolKey", "status"],
    ),
    effect: "write",
  },
  {
    name: "arrange_organize_spools",
    description:
      "Automatically arrange spools into Organize storage units using a sorting strategy and save the updated Organize state.",
    parameters: object({
      strategy: {
        type: "string",
        enum: [
          "material-color",
          "material-az",
          "color-material",
          "brand-material",
          "weight-asc",
          "weight-desc",
        ],
        description: "Sorting strategy for placing spools (default 'material-color').",
      },
      keepPlaced: bool(
        "Keep spools already marked 'placed' in their current target (default true).",
      ),
      skipEmpty: bool("Leave depleted spools (remainingWeight <= 0) unplaced (default false)."),
    }),
    effect: "write",
  },
  {
    name: "make_table",
    description:
      "Display an interactive table in the chat with a one-click CSV download for the user. Up to 1000 rows.",
    parameters: object(
      {
        title: str("Short table title."),
        columns: strList("Column headers."),
        rows: {
          type: "array",
          items: { type: "array", items: { type: ["string", "number", "boolean", "null"] } },
          description: "Rows matching the columns in order.",
        },
      },
      ["title", "columns", "rows"],
    ),
    effect: "read",
  },
  {
    name: "show_visual",
    description:
      "Render an inline KPI tile grid ('metrics') or horizontal bar chart ('bars') in the chat.",
    parameters: object(
      {
        kind: { type: "string", enum: ["metrics", "bars"], description: "Visual type." },
        title: str("Chart or tile title."),
        subtitle: str("Optional short subtitle."),
        unit: str("Unit suffix for bar values, e.g. 'g' or 'spools'."),
        metrics: {
          type: "array",
          items: object(
            {
              label: str("Metric label."),
              value: str("Formatted metric value."),
              detail: str("Optional sub-label."),
            },
            ["label", "value"],
          ),
        },
        bars: {
          type: "array",
          items: object(
            {
              label: str("Bar label."),
              value: num("Numeric bar value (>= 0)."),
              valueLabel: str("Optional formatted label."),
            },
            ["label", "value"],
          ),
        },
      },
      ["kind", "title"],
    ),
    effect: "read",
  },
  {
    name: "export_inventory_csv",
    description: "Generate a combined CSV export of all currently loaded spools for download.",
    parameters: object({}),
    effect: "read",
  },
  {
    name: "navigate_app",
    description:
      "Navigate the SpoolSync web app to a screen (inventory, insights, load, review, apply, tools, workshop, organize, share, or settings).",
    parameters: object(
      {
        route: {
          type: "string",
          enum: [...ASSISTANT_APP_ROUTES],
          description: "Target screen route.",
        },
        spool: str("Optional spool key (source:id) to open on Review."),
        issue: str("Optional health issue id to open on Tools."),
      },
      ["route"],
    ),
    effect: "read",
  },
  {
    name: "open_ui_overlay",
    description:
      "Open a built-in SpoolSync UI overlay: the command palette, keyboard shortcuts, setup guide, or guided tour.",
    parameters: object(
      {
        overlay: {
          type: "string",
          enum: ["palette", "shortcuts", "setup", "tour"],
          description: "Which overlay to open.",
        },
        query: str("Optional initial search query when opening the command palette."),
      },
      ["overlay"],
    ),
    effect: "read",
  },
  {
    name: "list_settings",
    description:
      "Read SpoolSync's adjustable app preferences (weight unit, low-stock threshold, auto-fetch, theme, assistant button visibility).",
    parameters: object({}),
    effect: "read",
  },
  {
    name: "update_settings",
    description:
      "Change one or more curated SpoolSync preferences by id. Call list_settings first to see valid ids and values.",
    parameters: object(
      {
        changes: {
          type: "array",
          items: object(
            {
              id: str("Setting id from list_settings."),
              value: {
                type: ["boolean", "number", "string"],
                description: "New setting value.",
              },
            },
            ["id", "value"],
          ),
          description: "List of setting updates.",
        },
      },
      ["changes"],
    ),
    effect: "write",
  },
  {
    name: "load_sample_data",
    description:
      "Load SpoolSync's built-in sample filament inventories into the app so the user can explore features immediately.",
    parameters: object({}),
    effect: "write",
  },
  {
    name: "stage_health_fix",
    description:
      "Stage a remaining-weight or location fix for a specific spool in the Health batch (user can review and apply later).",
    parameters: object(
      {
        spoolKey: str("Spool key in 'source:id' format."),
        field: {
          type: "string",
          enum: ["remainingWeight", "location"],
          description: "Field to stage a fix for.",
        },
        value: {
          type: ["number", "string"],
          description: "New remaining weight in grams, or new location string.",
        },
      },
      ["spoolKey", "field", "value"],
    ),
    effect: "write",
  },
  {
    name: "accept_all_suggestions",
    description:
      "Accept all pending automatic match suggestions in the active Sync session when two or more sources are loaded.",
    parameters: object({}),
    effect: "write",
  },
  {
    name: "clear_inventories",
    description:
      "Clear all loaded inventories and drafts from this browser tab so the user can start fresh.",
    parameters: object({}),
    effect: "write",
  },
]);

export function findAssistantTool(name: string): AssistantToolSpec | undefined {
  return ASSISTANT_TOOLS.find((tool) => tool.name === name);
}

export function assistantToolNeedsConfirmation(tool: AssistantToolSpec): boolean {
  return tool.effect !== "read";
}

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
        : { ok: false, error: `${spec.id} must be one of: ${(spec.options ?? []).join(", ")}.` };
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
    return { ok: false, error: "Give changes as [{ id, value }]. Call list_settings for ids." };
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

export function describeAssistantToolCall(call: AssistantToolCall): string {
  switch (call.name) {
    case "update_settings":
      return describeAssistantSettingChanges(SPOOLSYNC_ASSISTANT_SETTINGS, call.arguments);
    case "load_sample_data":
      return "Load SpoolSync sample inventories into this tab";
    case "stage_health_fix":
      return `Stage ${String(call.arguments.field ?? "fix")} = ${String(call.arguments.value ?? "")} for ${String(call.arguments.spoolKey ?? "spool")}`;
    case "accept_all_suggestions":
      return "Accept all pending sync match suggestions";
    case "clear_inventories":
      return "Clear all loaded inventories and drafts from this tab";
    case "move_organize_spool":
      return `Move ${String(call.arguments.spoolKey ?? "spool")} to ${String(call.arguments.location ?? "").trim() || "(unplaced)"}`;
    case "decide_organize_spool":
      return `Mark ${String(call.arguments.spoolKey ?? "spool")} as ${String(call.arguments.status ?? "placed")}`;
    case "arrange_organize_spools":
      return `Arrange spools in Organize (${String(call.arguments.strategy ?? "material-color")})`;
    default:
      return `Run ${call.name}`;
  }
}
