import {
  normalizeAssistantConnectionConfig,
  normalizeAssistantPrefs,
  ASSISTANT_PROVIDERS,
  type AssistantConnectionConfig,
  type AssistantPrefs,
} from "@spoolsync/core/assistant";

export const AI_CONFIG_STORAGE_KEY = "spoolsync:ai:config";
export const AI_KEY_STORAGE_KEY = "spoolsync:ai:key";
export const ASSISTANT_PREFS_STORAGE_KEY = "spoolsync:ai:prefs";
export const AI_SETTINGS_CHANGED_EVENT = "spoolsync:ai-settings-changed";
export const AI_CHAT_FORGOTTEN_EVENT = "spoolsync:ai-chat-forgotten";

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function notifyChanged(): void {
  try {
    document.dispatchEvent(new CustomEvent(AI_SETTINGS_CHANGED_EVENT));
  } catch {
    // Non-DOM test environment.
  }
}

export function readAiConfig(storage: Storage | null = getStorage()): AssistantConnectionConfig {
  try {
    const raw = storage?.getItem(AI_CONFIG_STORAGE_KEY);
    return normalizeAssistantConnectionConfig(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeAssistantConnectionConfig(null);
  }
}

export function saveAiConfig(
  config: AssistantConnectionConfig,
  storage: Storage | null = getStorage(),
): AssistantConnectionConfig {
  const normalized = normalizeAssistantConnectionConfig(config);
  try {
    storage?.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Storage quota or privacy mode; keep in-memory state working.
  }
  notifyChanged();
  return normalized;
}

/**
 * API keys are saved per provider, so switching provider never sends one provider's key to another.
 * An older install saved a single plain key; it is read as the current provider's key and rewritten
 * in this form.
 */
function readKeyMap(storage: Storage | null, provider: string): Record<string, string> {
  const raw = storage?.getItem(AI_KEY_STORAGE_KEY)?.trim();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    }
  } catch {
    // A plain key from an older install.
  }
  // Pin the older key to the provider it is read under now, so a later switch cannot carry it over.
  const migrated = { [provider]: raw };
  storage?.setItem(AI_KEY_STORAGE_KEY, JSON.stringify(migrated));
  return migrated;
}

/** The saved API key of the provider chosen in the saved connection settings. */
export function readAiApiKey(storage: Storage | null = getStorage()): string {
  try {
    const provider = readAiConfig(storage).provider;
    return (readKeyMap(storage, provider)[provider] ?? "").trim();
  } catch {
    return "";
  }
}

export function saveAiApiKey(apiKey: string, storage: Storage | null = getStorage()): void {
  const clean = apiKey.trim();
  try {
    const provider = readAiConfig(storage).provider;
    const keys = readKeyMap(storage, provider);
    if (clean) keys[provider] = clean;
    else delete keys[provider];
    if (Object.keys(keys).length) storage?.setItem(AI_KEY_STORAGE_KEY, JSON.stringify(keys));
    else storage?.removeItem(AI_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  notifyChanged();
}

export function clearAiApiKey(storage: Storage | null = getStorage()): void {
  saveAiApiKey("", storage);
}

export function readAssistantPrefs(storage: Storage | null = getStorage()): AssistantPrefs {
  try {
    const raw = storage?.getItem(ASSISTANT_PREFS_STORAGE_KEY);
    return normalizeAssistantPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeAssistantPrefs(null);
  }
}

export function saveAssistantPrefs(
  patch: Partial<AssistantPrefs>,
  storage: Storage | null = getStorage(),
): AssistantPrefs {
  const merged = normalizeAssistantPrefs({ ...readAssistantPrefs(storage), ...patch });
  try {
    storage?.setItem(ASSISTANT_PREFS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors.
  }
  notifyChanged();
  return merged;
}

export function resolveAiModel(config: AssistantConnectionConfig, prefs?: AssistantPrefs): string {
  const override = prefs?.model.trim();
  if (override) return override;
  const configured = config.model.trim();
  if (configured) return configured;
  return ASSISTANT_PROVIDERS[config.provider].defaultModel;
}

export function aiReadinessError(
  config: AssistantConnectionConfig,
  apiKey: string,
  prefs?: AssistantPrefs,
): string | null {
  if (config.provider === "none") {
    return "AI is off. Choose a provider in Settings → AI Assistant to start.";
  }
  const meta = ASSISTANT_PROVIDERS[config.provider];
  if (meta.requiresApiKey && !apiKey.trim()) {
    return `${meta.label} needs an API key. Add one in Settings → AI Assistant.`;
  }
  if (!config.baseUrl.trim()) {
    return `${meta.label} needs a base URL.`;
  }
  if (!resolveAiModel(config, prefs)) {
    return `${meta.label} needs a model name.`;
  }
  return null;
}
