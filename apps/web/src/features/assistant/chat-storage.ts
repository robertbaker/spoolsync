import { renderAssistantMarkdown, type AssistantMessage } from "@spoolsync/core/assistant";

import type { AssistantChatEntry } from "./assistant-chat.svelte";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

function isVisual(value: unknown): boolean {
  if (!isRecord(value) || !isString(value["title"])) return false;
  if (value["kind"] === "metrics")
    return (
      Array.isArray(value["metrics"]) &&
      value["metrics"].every(
        (metric) => isRecord(metric) && isString(metric["label"]) && isString(metric["value"]),
      )
    );
  if (value["kind"] === "bars")
    return (
      Array.isArray(value["bars"]) &&
      value["bars"].every(
        (bar) => isRecord(bar) && isString(bar["label"]) && Number.isFinite(bar["value"]),
      )
    );
  return false;
}

function isEntry(value: unknown): value is AssistantChatEntry {
  if (!isRecord(value) || !isString(value["id"])) return false;
  switch (value["kind"]) {
    case "user":
    case "error":
      return isString(value["text"]);
    case "assistant":
      return isString(value["text"]) && isString(value["html"]);
    case "tool":
      return (
        isString(value["callId"]) &&
        isString(value["label"]) &&
        ["running", "done", "error", "declined"].includes(value["status"] as string)
      );
    case "confirm":
      return (
        isString(value["callId"]) &&
        isString(value["text"]) &&
        (value["effect"] === "read" || value["effect"] === "write") &&
        ["pending", "approved", "declined"].includes(value["status"] as string)
      );
    case "table": {
      const table = value["table"];
      return (
        isRecord(table) &&
        isString(table["title"]) &&
        isStrings(table["columns"]) &&
        Array.isArray(table["rows"]) &&
        table["rows"].every((row) => Array.isArray(row))
      );
    }
    case "visual":
      return isVisual(value["visual"]);
    default:
      return false;
  }
}

function isMessage(value: unknown): value is AssistantMessage {
  return (
    isRecord(value) &&
    (value["role"] === "user" || value["role"] === "assistant" || value["role"] === "tool") &&
    isString(value["content"]) &&
    (value["toolCalls"] === undefined ||
      (Array.isArray(value["toolCalls"]) &&
        value["toolCalls"].every(
          (call) =>
            isRecord(call) &&
            isString(call["id"]) &&
            isString(call["name"]) &&
            isRecord(call["arguments"]),
        ))) &&
    (value["toolCallId"] === undefined || isString(value["toolCallId"])) &&
    (value["toolName"] === undefined || isString(value["toolName"]))
  );
}

/**
 * Keeps the newest `limit` messages, starting at a user message. A cut that begins on a tool result
 * (or a reply whose tool results were cut off) is rejected by the providers, so it is dropped.
 */
export function trimTranscript(
  messages: readonly AssistantMessage[],
  limit: number,
): AssistantMessage[] {
  const kept = messages.slice(-limit);
  const start = kept.findIndex((message) => message.role === "user");
  return start === -1 ? [] : kept.slice(start);
}

/**
 * Reads a saved assistant chat back. Anything of the wrong shape is dropped rather than trusted,
 * and an approval that was still pending when the page went away is treated as declined.
 */
export function parseStoredChat(raw: string): {
  entries: AssistantChatEntry[];
  transcript: AssistantMessage[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { entries: [], transcript: [] };
  }
  if (!isRecord(parsed)) return { entries: [], transcript: [] };
  const entries = Array.isArray(parsed["entries"]) ? parsed["entries"].filter(isEntry) : [];
  const transcript = Array.isArray(parsed["transcript"])
    ? trimTranscript(parsed["transcript"].filter(isMessage), Number.POSITIVE_INFINITY)
    : [];
  return {
    entries: entries.map((entry) => {
      if (entry.kind === "confirm" && entry.status === "pending")
        return { ...entry, status: "declined" as const };
      // The saved markup is never trusted: it is drawn again from the saved text.
      if (entry.kind === "assistant")
        return { ...entry, html: renderAssistantMarkdown(entry.text) };
      return entry;
    }),
    transcript,
  };
}
