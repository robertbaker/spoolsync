import {
  assistantTableResult,
  runAssistantTurn as runCoreTurn,
  type AssistantLoopDeps as AssistantCoreLoopDeps,
  type AssistantLoopEvent as AssistantCoreLoopEvent,
} from "@r5industries/assistant-core";

import {
  normalizeAssistantVisual,
  summarizeAssistantTableForModel,
  summarizeAssistantVisualForModel,
  type AssistantMessage,
  type AssistantVisual,
} from "./assistant-model";
import { assistantToolNeedsConfirmation, type AssistantToolSpec } from "./assistant-tools";

export {
  ASSISTANT_CONTEXT_MESSAGES,
  ASSISTANT_MAX_STEPS,
  AssistantAbortedError,
  trimAssistantHistory,
} from "@r5industries/assistant-core";

/** Larger than the package default, so long inventory results are not cut shorter. */
const TOOL_CONTENT_MAX_CHARS = 32_000;
const TABLE_LIMITS = { maxRows: 1000, maxColumns: Number.MAX_SAFE_INTEGER };

export type AssistantLoopEvent = AssistantCoreLoopEvent<AssistantToolSpec, AssistantVisual>;
export type AssistantLoopDeps = AssistantCoreLoopDeps<AssistantToolSpec, AssistantVisual>;

/** The shared agent loop with SpoolSync's chat-answered tools and confirmation rule. */
export function runAssistantTurn(
  history: readonly AssistantMessage[],
  deps: AssistantLoopDeps,
): Promise<AssistantMessage[]> {
  return runCoreTurn<AssistantToolSpec, AssistantVisual>(history, {
    needsConfirmation: assistantToolNeedsConfirmation,
    localTools: {
      make_table: (args) => assistantTableResult(args, TABLE_LIMITS),
      show_visual: (args) => {
        const checked = normalizeAssistantVisual(args);
        return checked.ok
          ? { ok: true, visual: checked.visual }
          : { ok: false, error: checked.error };
      },
    },
    summarizeTable: summarizeAssistantTableForModel,
    summarizeVisual: summarizeAssistantVisualForModel,
    maxToolContentChars: TOOL_CONTENT_MAX_CHARS,
    ...deps,
  });
}
