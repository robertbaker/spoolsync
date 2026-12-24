import {
  normalizeAssistantVisual,
  serializeAssistantToolContent,
  summarizeAssistantTableForModel,
  summarizeAssistantVisualForModel,
  type AssistantCompletion,
  type AssistantMessage,
  type AssistantTable,
  type AssistantToolCall,
  type AssistantToolResult,
  type AssistantVisual,
} from "./assistant-model";
import {
  assistantToolNeedsConfirmation,
  findAssistantTool,
  type AssistantToolSpec,
} from "./assistant-tools";

export const ASSISTANT_MAX_STEPS = 8;
export const ASSISTANT_CONTEXT_MESSAGES = 40;

export type AssistantLoopEvent =
  | { type: "message"; message: AssistantMessage }
  | { type: "tool-start"; call: AssistantToolCall; tool?: AssistantToolSpec }
  | { type: "tool-end"; call: AssistantToolCall; result: AssistantToolResult; declined?: boolean }
  | { type: "table"; call: AssistantToolCall; table: AssistantTable }
  | { type: "visual"; call: AssistantToolCall; visual: AssistantVisual }
  | { type: "thinking"; step: number; afterTools: boolean };

export interface AssistantLoopDeps {
  tools: readonly AssistantToolSpec[];
  complete(messages: AssistantMessage[], signal?: AbortSignal): Promise<AssistantCompletion>;
  runTool(call: AssistantToolCall, signal?: AbortSignal): Promise<AssistantToolResult>;
  confirm(call: AssistantToolCall, tool: AssistantToolSpec): Promise<boolean>;
  onEvent?(event: AssistantLoopEvent): void;
  signal?: AbortSignal;
  maxSteps?: number;
}

export class AssistantAbortedError extends Error {
  constructor() {
    super("Stopped.");
    this.name = "AssistantAbortedError";
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AssistantAbortedError();
}

/** Drops oldest messages while keeping context bounded and never starting on a tool result. */
export function trimAssistantHistory(
  messages: readonly AssistantMessage[],
  max = ASSISTANT_CONTEXT_MESSAGES,
): AssistantMessage[] {
  if (messages.length <= max) return [...messages];
  let start = messages.length - max;
  while (start < messages.length && messages[start]?.role !== "user") start += 1;
  // A turn with many tool calls can push its own question out of the window; keep from that
  // question on (even if longer than the limit) rather than sending no messages at all.
  if (start >= messages.length)
    start = Math.max(
      0,
      messages.findLastIndex(({ role }) => role === "user"),
    );
  return messages.slice(start);
}

function toolMessage(call: AssistantToolCall, result: AssistantToolResult): AssistantMessage {
  const payload = result.ok
    ? result.table
      ? summarizeAssistantTableForModel(result.table)
      : result.visual
        ? summarizeAssistantVisualForModel(result.visual)
        : result.content
    : { error: result.error || "The tool failed." };
  return {
    role: "tool",
    toolCallId: call.id,
    toolName: call.name,
    content: serializeAssistantToolContent(payload),
  };
}

function normalizeTableArgs(raw: Record<string, unknown>): AssistantToolResult {
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 120) : "";
  // Cells are read by the position their column had when the model wrote the rows, so a blank
  // header is dropped together with its cells instead of shifting later columns left.
  const named = (Array.isArray(raw.columns) ? raw.columns : [])
    .map((col, index) => ({ name: String(col ?? "").trim(), index }))
    .filter(({ name }) => name);
  const columns = named.map(({ name }) => name);
  const rawRows = Array.isArray(raw.rows) ? raw.rows : [];
  if (!title) return { ok: false, error: "Provide a table title." };
  if (!columns.length) return { ok: false, error: "Provide at least one column." };
  const rows = rawRows.slice(0, 1000).map((row) =>
    Array.isArray(row)
      ? named.map(({ index }) => {
          const cell = row[index];
          return cell === undefined ? null : (cell as string | number | boolean | null);
        })
      : columns.map(() => null),
  );
  return { ok: true, table: { title, columns, rows } };
}

export async function runAssistantTurn(
  history: readonly AssistantMessage[],
  deps: AssistantLoopDeps,
): Promise<AssistantMessage[]> {
  const added: AssistantMessage[] = [];
  const emit = (event: AssistantLoopEvent) => deps.onEvent?.(event);
  const offered = new Set(deps.tools.map((tool) => tool.name));
  const maxSteps = deps.maxSteps ?? ASSISTANT_MAX_STEPS;

  // Trimmed once, so the window cannot slide mid-turn and change what earlier reasoning followed.
  const context = trimAssistantHistory(history);

  for (let step = 0; step < maxSteps; step++) {
    throwIfAborted(deps.signal);
    emit({ type: "thinking", step, afterTools: step > 0 });
    const completion = await deps.complete([...context, ...added], deps.signal);
    throwIfAborted(deps.signal);
    const assistant: AssistantMessage = {
      role: "assistant",
      content: completion.text,
      ...(completion.toolCalls.length ? { toolCalls: completion.toolCalls } : {}),
      ...(completion.providerContent ? { providerContent: completion.providerContent } : {}),
    };
    added.push(assistant);
    emit({ type: "message", message: assistant });
    if (!completion.toolCalls.length) return added;

    for (const call of completion.toolCalls) {
      throwIfAborted(deps.signal);
      const tool = offered.has(call.name) ? findAssistantTool(call.name) : undefined;
      emit({ type: "tool-start", call, tool });
      let result: AssistantToolResult;
      let declined = false;
      if (!tool) {
        result = { ok: false, error: `Unknown tool ${call.name}.` };
      } else if (assistantToolNeedsConfirmation(tool) && !(await deps.confirm(call, tool))) {
        declined = true;
        result = {
          ok: false,
          error: "The user declined this action. Do not retry it unless they ask.",
        };
      } else if (call.name === "show_visual") {
        const visual = normalizeAssistantVisual(call.arguments);
        result = visual.ok
          ? { ok: true, visual: visual.visual }
          : { ok: false, error: visual.error };
      } else if (call.name === "make_table") {
        result = normalizeTableArgs(call.arguments);
      } else {
        try {
          result = await deps.runTool(call, deps.signal);
        } catch (error) {
          throwIfAborted(deps.signal);
          result = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      }
      throwIfAborted(deps.signal);
      emit({ type: "tool-end", call, result, declined });
      if (result.ok && result.table) emit({ type: "table", call, table: result.table });
      if (result.ok && result.visual) emit({ type: "visual", call, visual: result.visual });
      const message = toolMessage(call, result);
      added.push(message);
      emit({ type: "message", message });
    }
  }

  const stop: AssistantMessage = {
    role: "assistant",
    content: "I stopped after several tool steps without a final answer. Try a narrower question.",
  };
  added.push(stop);
  emit({ type: "message", message: stop });
  return added;
}
