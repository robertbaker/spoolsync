import { describe, expect, test } from "bun:test";

import { runAssistantTurn, trimAssistantHistory } from "./assistant-loop";
import {
  assistantTableToCsv,
  normalizeAssistantFabDock,
  normalizeAssistantVisual,
  type AssistantMessage,
  normalizeAssistantConnectionConfig,
  normalizeAssistantPrefs,
} from "./assistant-model";
import { coerceAssistantSettingValue, SPOOLSYNC_ASSISTANT_SETTINGS } from "./assistant-settings";
import { buildAssistantRequestBody, parseAssistantResponse } from "./assistant-wire";
import { clampLimit } from "./inventory-queries";

describe("assistant argument handling", () => {
  test("a fractional limit still returns at least one row", () => {
    expect(clampLimit(0.5, 30, 100)).toBe(1);
    expect(clampLimit(7.9, 30, 100)).toBe(7);
  });

  test("a table keeps each cell under its own column when a header is blank", async () => {
    const replies = [
      {
        text: "",
        toolCalls: [
          {
            id: "t1",
            name: "make_table",
            arguments: {
              title: "Stock",
              columns: ["Brand", "", "Grams"],
              rows: [["Acme", "x", 5]],
            },
          },
        ],
      },
      { text: "done", toolCalls: [] },
    ];
    let table: unknown;
    await runAssistantTurn([{ role: "user", content: "table" }], {
      tools: [
        {
          name: "make_table",
          description: "",
          parameters: {},
          effect: "read",
        },
      ],
      complete: async () => replies.shift()!,
      runTool: async () => ({ ok: false, error: "unused" }),
      confirm: async () => true,
      onEvent: (event) => {
        if (event.type === "table") table = event.table;
      },
    });
    expect(table).toEqual({ title: "Stock", columns: ["Brand", "Grams"], rows: [["Acme", 5]] });
  });

  test("table CSV neutralises formulas in text but keeps negative numbers", () => {
    expect(
      assistantTableToCsv({
        title: "Spools",
        columns: ["Name", "Delta"],
        rows: [['=HYPERLINK("http://x")', -5]],
      }),
    ).toBe('Name,Delta\r\n"\'=HYPERLINK(""http://x"")",-5');
  });

  test("a bar without a value is dropped instead of drawn as zero", () => {
    const result = normalizeAssistantVisual({
      kind: "bars",
      title: "Stock",
      bars: [
        { label: "Missing", value: null },
        { label: "Blank", value: "" },
        { label: "PLA", value: "12" },
      ],
    });
    expect(result.ok && result.visual.kind === "bars" && result.visual.bars).toEqual([
      { label: "PLA", value: 12 },
    ]);
  });

  test("the low-stock setting takes whole percentages only", () => {
    const spec = SPOOLSYNC_ASSISTANT_SETTINGS.find(({ id }) => id === "inventory.lowStockPercent")!;
    expect(coerceAssistantSettingValue(spec, 7.5).ok).toBe(false);
    expect(coerceAssistantSettingValue(spec, "10")).toEqual({ ok: true, value: 10 });
  });

  test("trimming never leaves a turn without its question", () => {
    const messages: AssistantMessage[] = [{ role: "user", content: "question" }];
    for (let index = 0; index < 6; index++) {
      messages.push({
        role: "assistant",
        content: "",
        toolCalls: [{ id: `c${index}`, name: "get_status", arguments: {} }],
      });
      messages.push({
        role: "tool",
        toolCallId: `c${index}`,
        toolName: "get_status",
        content: "{}",
      });
    }
    const trimmed = trimAssistantHistory(messages, 4);
    expect(trimmed[0]).toEqual({ role: "user", content: "question" });
  });
});

describe("assistant button dock", () => {
  test("a missing, null or blank offset falls back to the default, not the start edge", () => {
    for (const offset of [undefined, null, "", "  "])
      expect(normalizeAssistantFabDock({ edge: "left", offset })).toEqual({
        edge: "left",
        offset: 1,
      });
  });

  test("a real offset is kept and clamped", () => {
    expect(normalizeAssistantFabDock({ edge: "top", offset: 0 })?.offset).toBe(0);
    expect(normalizeAssistantFabDock({ edge: "top", offset: "0.4" })?.offset).toBe(0.4);
    expect(normalizeAssistantFabDock({ edge: "top", offset: 5 })?.offset).toBe(1);
  });
});

describe("Anthropic reasoning in tool loops", () => {
  const thinking = { type: "thinking", thinking: "", signature: "sig" };
  const toolUse = { type: "tool_use", id: "t1", name: "get_status", input: {} };

  const sent = (messages: Parameters<typeof buildAssistantRequestBody>[1]["messages"]) =>
    buildAssistantRequestBody("anthropic", { model: "m", system: "s", messages, tools: [] })
      .messages as { role: string; content: unknown[] }[];

  test("thinking blocks go back unchanged during the turn and are left out afterwards", () => {
    const completion = parseAssistantResponse("anthropic", { content: [thinking, toolUse] });
    const turn = [
      { role: "user" as const, content: "hi" },
      {
        role: "assistant" as const,
        content: completion.text,
        toolCalls: completion.toolCalls,
        providerContent: completion.providerContent,
      },
      { role: "tool" as const, content: "{}", toolCallId: "t1", toolName: "get_status" },
    ];

    expect(sent(turn)[1]!.content).toEqual([thinking, toolUse]);
    expect(sent([...turn, { role: "user", content: "next" }])[1]!.content).toEqual([toolUse]);
  });

  test("a long transcript does not slide its window in the middle of a turn", async () => {
    const history = Array.from({ length: 20 }, (_, i) => [
      { role: "user" as const, content: `q${i}` },
      { role: "assistant" as const, content: `a${i}` },
    ]).flat();
    history.push({ role: "user", content: "now" } as (typeof history)[number]);
    const firsts: string[] = [];
    await runAssistantTurn(history, {
      tools: [],
      complete: async (messages) => {
        firsts.push(messages[0]!.content);
        return {
          text: "",
          toolCalls: firsts.length < 4 ? [{ id: "x", name: "nope", arguments: {} }] : [],
        };
      },
      runTool: async () => ({ ok: true }),
      confirm: async () => true,
    });

    expect(new Set(firsts).size).toBe(1);
  });

  test("saved retired Claude models fall back to the current default", () => {
    const config = { provider: "anthropic", model: "claude-sonnet-4-20250514" };
    expect(normalizeAssistantConnectionConfig(config).model).toBe("");
    expect(normalizeAssistantPrefs({ model: "claude-3-5-haiku-latest" }).model).toBe("");
    expect(normalizeAssistantPrefs({ model: "claude-haiku-5-5" }).model).toBe("claude-haiku-5-5");
  });
});
