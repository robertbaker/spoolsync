import { describe, expect, it } from "bun:test";

import {
  aiReadinessError,
  clearAiApiKey,
  readAiApiKey,
  readAiConfig,
  readAssistantPrefs,
  resolveAiModel,
  saveAiApiKey,
  saveAiConfig,
  saveAssistantPrefs,
} from "./ai-settings";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("ai-settings", () => {
  it("persists provider config, api key, and prefs independently", () => {
    const storage = memoryStorage();
    expect(readAiConfig(storage).provider).toBe("none");
    expect(aiReadinessError(readAiConfig(storage), "", readAssistantPrefs(storage))).toContain(
      "AI is off",
    );

    const saved = saveAiConfig({ provider: "openai", baseUrl: "", model: "gpt-4.1" }, storage);
    expect(saved.baseUrl).toBe("https://api.openai.com/v1");
    expect(aiReadinessError(saved, "", readAssistantPrefs(storage))).toContain("needs an API key");

    saveAiApiKey("sk-test-123", storage);
    expect(readAiApiKey(storage)).toBe("sk-test-123");
    expect(aiReadinessError(saved, readAiApiKey(storage))).toBeNull();

    const prefs = saveAssistantPrefs({ model: "gpt-4.1-mini", showFab: false }, storage);
    expect(resolveAiModel(saved, prefs)).toBe("gpt-4.1-mini");
    expect(prefs.showFab).toBe(false);

    clearAiApiKey(storage);
    expect(readAiApiKey(storage)).toBe("");
  });
});
