import {
  assistantTableFileName as tableFileName,
  normalizeAssistantFabDock,
  type AssistantFabDock,
  type AssistantProviderMeta as AssistantCoreProviderMeta,
  type AssistantTable,
  type AssistantToolResult as AssistantCoreToolResult,
} from "@r5industries/assistant-core";

/**
 * SpoolSync's provider table, preferences and visuals for the in-app AI assistant; the
 * provider-neutral parts come from `@r5industries/assistant-core`. Pure TypeScript with no DOM,
 * storage, or network dependencies.
 */

export {
  assistantPanelPlacement,
  assistantTableToCsv,
  normalizeAssistantFabDock,
  snapAssistantFabDock,
} from "@r5industries/assistant-core";
export type {
  AssistantCell,
  AssistantCompletion,
  AssistantFabDock,
  AssistantMessage,
  AssistantRole,
  AssistantTable,
  AssistantToolCall,
  AssistantWireFormat,
} from "@r5industries/assistant-core";

export interface AssistantVisualMetric {
  label: string;
  value: string;
  detail?: string;
}

export interface AssistantVisualBar {
  label: string;
  value: number;
  valueLabel?: string;
}

export type AssistantVisual =
  | {
      kind: "metrics";
      title: string;
      subtitle?: string;
      metrics: AssistantVisualMetric[];
    }
  | {
      kind: "bars";
      title: string;
      subtitle?: string;
      unit?: string;
      bars: AssistantVisualBar[];
    };

export type AssistantToolResult = AssistantCoreToolResult<AssistantVisual>;

export type AssistantProviderId =
  | "none"
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "ollama"
  | "custom";

export interface AssistantProviderMeta extends AssistantCoreProviderMeta {
  id: AssistantProviderId;
  label: string;
  defaultModel: string;
  requiresApiKey: boolean;
  allowsCustomBaseUrl: boolean;
  modelPlaceholder: string;
}

export const ASSISTANT_PROVIDERS = {
  none: {
    id: "none",
    label: "Off",
    wireFormat: "openai",
    openAiMaxTokensField: "max_tokens",
    defaultBaseUrl: "",
    defaultModel: "",
    requiresApiKey: false,
    allowsCustomBaseUrl: false,
    modelPlaceholder: "",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    wireFormat: "openai",
    openAiMaxTokensField: "max_tokens",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
    requiresApiKey: true,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "gpt-4.1-mini",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    wireFormat: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-5-6",
    requiresApiKey: true,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "claude-sonnet-5-6",
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    wireFormat: "openai",
    openAiMaxTokensField: "max_tokens",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    requiresApiKey: true,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "gemini-2.5-flash",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    wireFormat: "openai",
    openAiMaxTokensField: "max_tokens",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4.1-mini",
    requiresApiKey: true,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "openai/gpt-4.1-mini",
    headers: { "X-Title": "SpoolSync" },
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local)",
    wireFormat: "ollama",
    defaultBaseUrl: "http://127.0.0.1:11434",
    defaultModel: "llama3.2",
    requiresApiKey: false,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "llama3.2",
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI-compatible",
    wireFormat: "openai",
    openAiMaxTokensField: "max_tokens",
    defaultBaseUrl: "http://127.0.0.1:1234/v1",
    defaultModel: "",
    requiresApiKey: false,
    allowsCustomBaseUrl: true,
    modelPlaceholder: "model-id",
  },
} as const satisfies Record<AssistantProviderId, AssistantProviderMeta>;

export const ASSISTANT_PROVIDER_IDS = Object.keys(ASSISTANT_PROVIDERS) as AssistantProviderId[];

export interface AssistantConnectionConfig {
  provider: AssistantProviderId;
  baseUrl: string;
  model: string;
}

export interface AssistantPrefs {
  model: string;
  showFab: boolean;
  fabDock: AssistantFabDock | null;
}

export type AssistantSuggestionTopic = "inventory" | "health" | "reorder" | "sync" | "help";

export interface AssistantSuggestion {
  text: string;
  reason: string;
  topic: AssistantSuggestionTopic;
}

export const DEFAULT_ASSISTANT_PREFS: AssistantPrefs = Object.freeze({
  model: "",
  showFab: true,
  fabDock: null,
});

/** Models SpoolSync once offered that the provider has retired; requests naming them fail. */
const RETIRED_MODELS: ReadonlySet<string> = new Set([
  "claude-sonnet-4-20250514",
  "claude-3-7-sonnet-latest",
  "claude-3-5-haiku-latest",
]);

/** A saved model name; a retired one is cleared so the provider's default applies. */
function savedModel(raw: unknown): string {
  const model = typeof raw === "string" ? raw.trim().slice(0, 200) : "";
  return RETIRED_MODELS.has(model) ? "" : model;
}

export function normalizeAssistantConnectionConfig(raw: unknown): AssistantConnectionConfig {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<AssistantConnectionConfig>;
  const provider =
    typeof value.provider === "string" && Object.hasOwn(ASSISTANT_PROVIDERS, value.provider)
      ? (value.provider as AssistantProviderId)
      : "none";
  const meta = ASSISTANT_PROVIDERS[provider];
  const baseUrl =
    typeof value.baseUrl === "string" && value.baseUrl.trim()
      ? value.baseUrl.trim().slice(0, 500)
      : meta.defaultBaseUrl;
  return { provider, baseUrl, model: savedModel(value.model) };
}

export function normalizeAssistantPrefs(raw: unknown): AssistantPrefs {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<AssistantPrefs>;
  return {
    model: savedModel(value.model),
    showFab: value.showFab !== false,
    fabDock: normalizeAssistantFabDock(value.fabDock),
  };
}

export function normalizeAssistantVisual(
  raw: unknown,
): { ok: true; visual: AssistantVisual } | { ok: false; error: string } {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind = value.kind;
  const title = typeof value.title === "string" ? value.title.trim().slice(0, 120) : "";
  const subtitle =
    typeof value.subtitle === "string" && value.subtitle.trim()
      ? value.subtitle.trim().slice(0, 160)
      : undefined;
  if (!title) return { ok: false, error: "Give the visual a short title." };

  if (kind === "metrics") {
    const rawMetrics = Array.isArray(value.metrics) ? value.metrics : [];
    const metrics: AssistantVisualMetric[] = [];
    for (const entry of rawMetrics.slice(0, 8)) {
      const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const label = typeof item.label === "string" ? item.label.trim().slice(0, 60) : "";
      const val =
        typeof item.value === "string" || typeof item.value === "number"
          ? String(item.value).trim().slice(0, 60)
          : "";
      const detail =
        typeof item.detail === "string" && item.detail.trim()
          ? item.detail.trim().slice(0, 80)
          : undefined;
      if (label && val) metrics.push({ label, value: val, ...(detail ? { detail } : {}) });
    }
    if (!metrics.length) return { ok: false, error: "Provide at least one metric tile." };
    return {
      ok: true,
      visual: { kind: "metrics", title, ...(subtitle ? { subtitle } : {}), metrics },
    };
  }

  if (kind === "bars") {
    const unit =
      typeof value.unit === "string" && value.unit.trim()
        ? value.unit.trim().slice(0, 20)
        : undefined;
    const rawBars = Array.isArray(value.bars) ? value.bars : [];
    const bars: AssistantVisualBar[] = [];
    for (const entry of rawBars.slice(0, 20)) {
      const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const label = typeof item.label === "string" ? item.label.trim().slice(0, 60) : "";
      // `Number(null)` and `Number("")` are 0, which would draw a missing value as an empty bar.
      const num =
        typeof item.value === "number" || (typeof item.value === "string" && item.value.trim())
          ? Number(item.value)
          : Number.NaN;
      const valueLabel =
        typeof item.valueLabel === "string" && item.valueLabel.trim()
          ? item.valueLabel.trim().slice(0, 40)
          : undefined;
      if (label && Number.isFinite(num) && num >= 0) {
        bars.push({ label, value: num, ...(valueLabel ? { valueLabel } : {}) });
      }
    }
    if (!bars.length) return { ok: false, error: "Provide at least one bar entry." };
    return {
      ok: true,
      visual: {
        kind: "bars",
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(unit ? { unit } : {}),
        bars,
      },
    };
  }

  return { ok: false, error: 'Visual kind must be "metrics" or "bars".' };
}

export function summarizeAssistantTableForModel(table: AssistantTable): Record<string, unknown> {
  return {
    shownToUser: true,
    title: table.title,
    columns: table.columns,
    rowCount: table.rows.length,
    sampleRows: table.rows.slice(0, 5),
  };
}

export function summarizeAssistantVisualForModel(visual: AssistantVisual): Record<string, unknown> {
  return {
    shownToUser: true,
    kind: visual.kind,
    title: visual.title,
    count: visual.kind === "metrics" ? visual.metrics.length : visual.bars.length,
  };
}

export function assistantTableFileName(title: string): string {
  return tableFileName(title, { fallback: "spoolsync-table", maxLength: 48, extension: "csv" });
}
