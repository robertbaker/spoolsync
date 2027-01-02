import {
  ASSISTANT_PROVIDERS,
  AssistantHttpError,
  assistantProviders,
  type AssistantCompletion,
  type AssistantConnectionConfig,
  type AssistantMessage,
  type AssistantToolSpec,
} from "@spoolsync/core/assistant";

import { aiReadinessError, resolveAiModel } from "./ai-settings";

const REQUEST_TIMEOUT_MS = 45_000;

export interface AiCompletionRequest {
  config: AssistantConnectionConfig;
  apiKey: string;
  modelOverride?: string;
  system: string;
  messages: readonly AssistantMessage[];
  tools: readonly AssistantToolSpec[];
  signal?: AbortSignal;
}

function extractErrorMessage(data: unknown, status: number, providerLabel: string): string {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === "string" && obj.error.trim()) return obj.error.trim();
    if (obj.error && typeof obj.error === "object") {
      const msg = (obj.error as Record<string, unknown>).message;
      if (typeof msg === "string" && msg.trim()) return msg.trim();
    }
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message.trim();
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} rejected the API key (${status}). Check your key in Settings → AI Assistant.`;
  }
  if (status === 429) {
    return `${providerLabel} rate-limited the request (429). Wait a moment and try again.`;
  }
  return `${providerLabel} returned HTTP ${status}.`;
}

export async function requestAiCompletion(
  request: AiCompletionRequest,
): Promise<AssistantCompletion> {
  const model = request.modelOverride?.trim() || resolveAiModel(request.config);
  const readiness = aiReadinessError(request.config, request.apiKey, {
    model,
    showFab: true,
    fabDock: null,
  });
  if (readiness) throw new Error(readiness);

  const provider = request.config.provider;
  const meta = ASSISTANT_PROVIDERS[provider];
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;

  try {
    return await assistantProviders.complete(provider, {
      apiKey: request.apiKey,
      baseUrl: request.config.baseUrl,
      model,
      system: request.system,
      messages: request.messages,
      tools: request.tools,
      signal,
      send: async ({ url, method, headers, body, signal }) => {
        let response: Response;
        try {
          response = await fetch(url, {
            method,
            headers,
            body: JSON.stringify(body),
            signal: signal ?? null,
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === "TimeoutError") {
            throw new Error(`${meta.label} timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`);
          }
          if (request.signal?.aborted) throw error;
          if (provider === "ollama") {
            throw new Error(
              `Could not reach Ollama at ${request.config.baseUrl}. Make sure Ollama is running and allows this origin (OLLAMA_ORIGINS).`,
            );
          }
          throw new Error(
            `Network error reaching ${meta.label}: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          );
        }

        let data: unknown = null;
        try {
          data = await response.json();
        } catch {
          data = null;
        }
        return { status: response.status, data };
      },
    });
  } catch (error) {
    if (!(error instanceof AssistantHttpError)) throw error;
    throw new Error(extractErrorMessage(error.data, error.status, meta.label), { cause: error });
  }
}

export interface AiModelOption {
  id: string;
  label: string;
}

const ANTHROPIC_MODELS: readonly AiModelOption[] = [
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
  { id: "claude-opus-5-6", label: "Claude Opus 5.6" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
];

export async function fetchAiModels(
  config: AssistantConnectionConfig,
  apiKey: string,
): Promise<AiModelOption[]> {
  if (config.provider === "none") return [];
  if (config.provider === "anthropic") return [...ANTHROPIC_MODELS];

  const cleanBase = (config.baseUrl || ASSISTANT_PROVIDERS[config.provider].defaultBaseUrl).replace(
    /\/+$/,
    "",
  );
  const headers: Record<string, string> = {};
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const url = config.provider === "ollama" ? `${cleanBase}/api/tags` : `${cleanBase}/models`;
  const response = await fetch(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Could not load models (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as Record<string, unknown>;
  if (config.provider === "ollama") {
    const models = Array.isArray(data.models) ? data.models : [];
    return models
      .map((item) => {
        const name =
          item && typeof item === "object"
            ? String((item as Record<string, unknown>).name ?? "")
            : "";
        return name ? { id: name, label: name } : null;
      })
      .filter((item): item is AiModelOption => item !== null)
      .toSorted((a, b) => a.label.localeCompare(b.label));
  }

  const list = Array.isArray(data.data) ? data.data : [];
  return list
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === "string" ? obj.id : "";
      if (!id) return null;
      const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : id;
      return { id, label: name };
    })
    .filter((item): item is AiModelOption => item !== null)
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

export async function testAiConnection(
  config: AssistantConnectionConfig,
  apiKey: string,
): Promise<{ ok: true; reply: string } | { ok: false; error: string }> {
  try {
    const completion = await requestAiCompletion({
      config,
      apiKey,
      system: "Reply with a short greeting.",
      messages: [{ role: "user", content: "Say hello in 5 words or fewer." }],
      tools: [],
    });
    return { ok: true, reply: completion.text || "Connected." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
