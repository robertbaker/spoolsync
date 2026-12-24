import {
  ASSISTANT_PROVIDERS,
  type AssistantCompletion,
  type AssistantMessage,
  type AssistantProviderId,
  type AssistantToolCall,
  type AssistantWireFormat,
} from "./assistant-model";
import type { AssistantToolSpec } from "./assistant-tools";

/**
 * Pure request builders and response parsers for tool-calling chat across OpenAI-compatible,
 * Anthropic Messages, and Ollama `/api/chat` wire formats.
 */

export const ASSISTANT_MAX_OUTPUT_TOKENS = 4096;
export const ASSISTANT_OLLAMA_NUM_CTX = 32768;

export function assistantWireFormatFor(provider: AssistantProviderId): AssistantWireFormat {
  return ASSISTANT_PROVIDERS[provider].wireFormat;
}

export function assistantEndpointUrl(provider: AssistantProviderId, baseUrl: string): string {
  const clean = (baseUrl || ASSISTANT_PROVIDERS[provider].defaultBaseUrl).replace(/\/+$/, "");
  const format = assistantWireFormatFor(provider);
  if (format === "anthropic") return `${clean}/messages`;
  if (format === "ollama") return `${clean}/api/chat`;
  return `${clean}/chat/completions`;
}

export function assistantRequestHeaders(
  provider: AssistantProviderId,
  apiKey: string,
): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = apiKey.trim();
  if (provider === "anthropic") {
    if (key) headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
    return headers;
  }
  if (key) headers.Authorization = `Bearer ${key}`;
  if (provider === "openrouter") {
    headers["X-Title"] = "SpoolSync";
  }
  return headers;
}

export interface AssistantRequestInput {
  model: string;
  system: string;
  messages: readonly AssistantMessage[];
  tools: readonly AssistantToolSpec[];
  maxTokens?: number;
}

function openAiTools(tools: readonly AssistantToolSpec[]) {
  return tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
}

function toOpenAiMessages(system: string, messages: readonly AssistantMessage[]) {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const message of messages) {
    if (message.role === "tool") {
      out.push({ role: "tool", tool_call_id: message.toolCallId, content: message.content });
    } else if (message.role === "assistant" && message.toolCalls?.length) {
      out.push({
        role: "assistant",
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        })),
      });
    } else {
      out.push({ role: message.role, content: message.content });
    }
  }
  return out;
}

function toOllamaMessages(system: string, messages: readonly AssistantMessage[]) {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const message of messages) {
    if (message.role === "tool") {
      out.push({ role: "tool", content: message.content, tool_name: message.toolName });
    } else if (message.role === "assistant" && message.toolCalls?.length) {
      out.push({
        role: "assistant",
        content: message.content,
        tool_calls: message.toolCalls.map((call) => ({
          function: { name: call.name, arguments: call.arguments },
        })),
      });
    } else {
      out.push({ role: message.role, content: message.content });
    }
  }
  return out;
}

type AnthropicBlock = Record<string, unknown>;

function toAnthropicMessages(messages: readonly AssistantMessage[]) {
  const out: { role: "user" | "assistant"; content: AnthropicBlock[] }[] = [];
  const push = (role: "user" | "assistant", blocks: AnthropicBlock[]) => {
    if (!blocks.length) return;
    const last = out.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  // Reasoning is replayed only for the turn in progress: it is tied to the system prompt it was
  // written under, which later turns may change.
  const turnStart = messages.findLastIndex(({ role }) => role === "user");
  for (const [index, message] of messages.entries()) {
    if (message.role === "tool") {
      push("user", [
        { type: "tool_result", tool_use_id: message.toolCallId, content: message.content },
      ]);
    } else if (message.role === "assistant" && index > turnStart && message.providerContent) {
      push("assistant", [...(message.providerContent as AnthropicBlock[])]);
    } else if (message.role === "assistant") {
      const blocks: AnthropicBlock[] = [];
      if (message.content.trim()) blocks.push({ type: "text", text: message.content });
      for (const call of message.toolCalls ?? []) {
        blocks.push({ type: "tool_use", id: call.id, name: call.name, input: call.arguments });
      }
      push("assistant", blocks);
    } else if (message.content.trim()) {
      push("user", [{ type: "text", text: message.content }]);
    }
  }
  return out;
}

export function buildAssistantRequestBody(
  format: AssistantWireFormat,
  input: AssistantRequestInput,
): Record<string, unknown> {
  const maxTokens = input.maxTokens ?? ASSISTANT_MAX_OUTPUT_TOKENS;
  const hasTools = input.tools.length > 0;
  if (format === "anthropic") {
    return {
      model: input.model,
      max_tokens: maxTokens,
      system: input.system,
      messages: toAnthropicMessages(input.messages),
      ...(hasTools
        ? {
            tools: input.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters,
            })),
          }
        : {}),
    };
  }
  if (format === "ollama") {
    return {
      model: input.model,
      stream: false,
      messages: toOllamaMessages(input.system, input.messages),
      ...(hasTools ? { tools: openAiTools(input.tools) } : {}),
      options: { num_ctx: ASSISTANT_OLLAMA_NUM_CTX, num_predict: maxTokens },
    };
  }
  return {
    model: input.model,
    messages: toOpenAiMessages(input.system, input.messages),
    ...(hasTools ? { tools: openAiTools(input.tools), tool_choice: "auto" } : {}),
    max_tokens: maxTokens,
  };
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function parseAssistantResponse(
  format: AssistantWireFormat,
  data: unknown,
): AssistantCompletion {
  const body = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const model = typeof body.model === "string" ? body.model : undefined;

  if (format === "anthropic") {
    const blocks = Array.isArray(body.content) ? body.content : [];
    const texts: string[] = [];
    const toolCalls: AssistantToolCall[] = [];
    for (const block of blocks) {
      const item = (block && typeof block === "object" ? block : {}) as Record<string, unknown>;
      if (item.type === "text" && typeof item.text === "string") texts.push(item.text);
      if (item.type === "tool_use" && typeof item.name === "string") {
        toolCalls.push({
          id: typeof item.id === "string" ? item.id : `call_${toolCalls.length}`,
          name: item.name,
          arguments: parseJsonObject(item.input),
        });
      }
    }
    const thought = blocks.some((block) => {
      const type = (block as Record<string, unknown> | null)?.type;
      return type === "thinking" || type === "redacted_thinking";
    });
    return {
      text: texts.join("\n").trim(),
      toolCalls,
      ...(model ? { model } : {}),
      ...(thought ? { providerContent: blocks } : {}),
    };
  }

  if (format === "ollama") {
    const message = (
      body.message && typeof body.message === "object" ? body.message : {}
    ) as Record<string, unknown>;
    const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    const toolCalls: AssistantToolCall[] = rawCalls.flatMap((entry, index) => {
      const call = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const fn = (
        call.function && typeof call.function === "object" ? call.function : {}
      ) as Record<string, unknown>;
      if (typeof fn.name !== "string") return [];
      return [
        {
          id: typeof call.id === "string" ? call.id : `ollama_${index}`,
          name: fn.name,
          arguments: parseJsonObject(fn.arguments),
        },
      ];
    });
    const text = typeof message.content === "string" ? message.content.trim() : "";
    return { text, toolCalls, ...(model ? { model } : {}) };
  }

  const choices = Array.isArray(body.choices) ? body.choices : [];
  const first = (choices[0] && typeof choices[0] === "object" ? choices[0] : {}) as Record<
    string,
    unknown
  >;
  const message = (
    first.message && typeof first.message === "object" ? first.message : {}
  ) as Record<string, unknown>;
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const toolCalls: AssistantToolCall[] = rawCalls.flatMap((entry, index) => {
    const call = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const fn = (call.function && typeof call.function === "object" ? call.function : {}) as Record<
      string,
      unknown
    >;
    if (typeof fn.name !== "string") return [];
    return [
      {
        id: typeof call.id === "string" ? call.id : `call_${index}`,
        name: fn.name,
        arguments: parseJsonObject(fn.arguments),
      },
    ];
  });
  const text = typeof message.content === "string" ? message.content.trim() : "";
  return { text, toolCalls, ...(model ? { model } : {}) };
}
