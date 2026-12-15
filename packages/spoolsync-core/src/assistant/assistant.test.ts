import { describe, expect, it } from "bun:test";

import {
  ASSISTANT_TOOLS,
  assistantEndpointUrl,
  assistantRequestHeaders,
  assistantTableToCsv,
  buildAssistantRequestBody,
  buildAssistantSuggestions,
  buildAssistantSystemPrompt,
  describeAssistantToolCall,
  normalizeAssistantSettingChanges,
  normalizeAssistantVisual,
  parseAssistantResponse,
  renderAssistantMarkdown,
  runAssistantTurn,
  SPOOLSYNC_ASSISTANT_SETTINGS,
  trimAssistantHistory,
  type AssistantMessage,
} from "../assistant";

describe("assistant wire formats", () => {
  it("builds OpenAI, Anthropic, and Ollama request bodies", () => {
    const messages: AssistantMessage[] = [
      { role: "user", content: "Check status" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "c1", name: "get_status", arguments: {} }],
      },
      { role: "tool", toolCallId: "c1", toolName: "get_status", content: '{"totalSpools":4}' },
    ];
    const firstTool = ASSISTANT_TOOLS.slice(0, 1);
    const openai = buildAssistantRequestBody("openai", {
      model: "gpt-4.1-mini",
      system: "sys",
      messages,
      tools: firstTool,
    });
    expect(openai.model).toBe("gpt-4.1-mini");
    expect((openai.messages as unknown[]).length).toBe(4);

    const anthropic = buildAssistantRequestBody("anthropic", {
      model: "claude-sonnet-4-20250514",
      system: "sys",
      messages,
      tools: firstTool,
    });
    expect(anthropic.system).toBe("sys");
    expect((anthropic.messages as unknown[]).length).toBe(3);

    const ollama = buildAssistantRequestBody("ollama", {
      model: "llama3.2",
      system: "sys",
      messages,
      tools: firstTool,
    });
    expect(ollama.stream).toBe(false);
  });

  it("parses tool calls across wire formats", () => {
    const openai = parseAssistantResponse("openai", {
      model: "gpt-4.1-mini",
      choices: [
        {
          message: {
            content: "Checking",
            tool_calls: [{ id: "t1", function: { name: "get_status", arguments: '{"a":1}' } }],
          },
        },
      ],
    });
    expect(openai.text).toBe("Checking");
    expect(openai.toolCalls).toEqual([{ id: "t1", name: "get_status", arguments: { a: 1 } }]);

    const anthropic = parseAssistantResponse("anthropic", {
      content: [
        { type: "text", text: "Hello" },
        { type: "tool_use", id: "a1", name: "list_spools", input: { material: "PLA" } },
      ],
    });
    expect(anthropic.text).toBe("Hello");
    expect(anthropic.toolCalls).toEqual([
      { id: "a1", name: "list_spools", arguments: { material: "PLA" } },
    ]);
  });

  it("builds provider endpoint URLs and headers", () => {
    expect(assistantEndpointUrl("openai", "")).toBe("https://api.openai.com/v1/chat/completions");
    expect(assistantEndpointUrl("anthropic", "")).toBe("https://api.anthropic.com/v1/messages");
    expect(assistantEndpointUrl("ollama", "http://localhost:11434/")).toBe(
      "http://localhost:11434/api/chat",
    );
    expect(
      assistantRequestHeaders("anthropic", "sk-ant")["anthropic-dangerous-direct-browser-access"],
    ).toBe("true");
  });
});

describe("assistant tools, settings, and visuals", () => {
  it("validates curated setting changes", () => {
    const ok = normalizeAssistantSettingChanges(SPOOLSYNC_ASSISTANT_SETTINGS, {
      changes: [
        { id: "display.weightUnit", value: "oz" },
        { id: "inventory.lowStockPercent", value: "25" },
      ],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.changes[0]?.value).toBe("oz");
      expect(ok.changes[1]?.value).toBe(25);
    }

    const bad = normalizeAssistantSettingChanges(SPOOLSYNC_ASSISTANT_SETTINGS, {
      changes: [{ id: "unknown.key", value: 1 }],
    });
    expect(bad.ok).toBe(false);
    expect(
      describeAssistantToolCall({ id: "1", name: "load_sample_data", arguments: {} }),
    ).toContain("sample");
  });

  it("normalizes visuals and formats CSV tables", () => {
    const bars = normalizeAssistantVisual({
      kind: "bars",
      title: "Remaining by material",
      unit: "g",
      bars: [{ label: "PLA", value: 1200 }],
    });
    expect(bars.ok).toBe(true);
    expect(
      assistantTableToCsv({
        title: "Spools",
        columns: ["Brand", "Notes"],
        rows: [['"Bambu"', "line\nbreak"]],
      }),
    ).toBe('Brand,Notes\r\n"""Bambu""","line\nbreak"');
  });
});

describe("assistant prompt, markdown, and agent loop", () => {
  it("escapes raw HTML in markdown", () => {
    const html = renderAssistantMarkdown("<script>alert(1)</script>\n- **PLA** `100g`");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>PLA</strong>");
    expect(html).toContain("<code>100g</code>");
    expect(renderAssistantMarkdown("[link](https://example.com/a*b*c)")).toContain(
      'href="https://example.com/a*b*c"',
    );
  });

  it("builds context-aware prompt and suggestions", () => {
    const prompt = buildAssistantSystemPrompt({
      route: "inventory",
      loadedSources: ["spoolman"],
      totalSpools: 12,
      lowStockPercent: 20,
      weightUnit: "g",
    });
    expect(prompt).toContain("totalSpools=12");
    expect(buildAssistantSuggestions({ totalSpools: 0, loadedSourcesCount: 0 })[0]?.text).toContain(
      "sample",
    );
    expect(buildAssistantSuggestions({ totalSpools: 10, loadedSourcesCount: 2 }).length).toBe(4);
  });

  it("runs tool loop and honors confirmation decline", async () => {
    let step = 0;
    const history: AssistantMessage[] = [{ role: "user", content: "Load sample" }];
    const added = await runAssistantTurn(history, {
      tools: ASSISTANT_TOOLS,
      async complete() {
        step += 1;
        if (step === 1) {
          return {
            text: "",
            toolCalls: [{ id: "call-1", name: "load_sample_data", arguments: {} }],
          };
        }
        return { text: "Okay, I left your inventory as is.", toolCalls: [] };
      },
      async runTool() {
        throw new Error("should not execute declined write tool");
      },
      async confirm() {
        return false;
      },
    });
    expect(added.at(-1)?.content).toBe("Okay, I left your inventory as is.");
    expect(added.some((m) => m.role === "tool" && m.content.includes("declined"))).toBe(true);
  });

  it("trims history starting at a user message", () => {
    const messages: AssistantMessage[] = [
      { role: "user", content: "u1" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "1", name: "get_status", arguments: {} }],
      },
      { role: "tool", toolCallId: "1", toolName: "get_status", content: "{}" },
      { role: "user", content: "u2" },
      { role: "assistant", content: "a2" },
    ];
    const trimmed = trimAssistantHistory(messages, 4);
    expect(trimmed[0]).toEqual({ role: "user", content: "u2" });
  });

  it("omits tools and tool_choice when no tools are provided", () => {
    for (const format of ["openai", "anthropic", "ollama"] as const) {
      const body = buildAssistantRequestBody(format, {
        model: "test-model",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
        tools: [],
      });
      expect("tools" in body).toBe(false);
      expect("tool_choice" in body).toBe(false);
    }
  });
});
