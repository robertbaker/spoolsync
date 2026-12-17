import { describe, expect, test } from "bun:test";

import { runAssistantTurn, trimAssistantHistory } from "./assistant-loop";
import {
  assistantTableToCsv,
  normalizeAssistantFabDock,
  normalizeAssistantVisual,
  type AssistantMessage,
} from "./assistant-model";
import { coerceAssistantSettingValue, SPOOLSYNC_ASSISTANT_SETTINGS } from "./assistant-settings";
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
