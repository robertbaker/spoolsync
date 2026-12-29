import {
  ASSISTANT_TOOLS,
  AssistantAbortedError,
  buildAssistantSuggestions,
  buildAssistantSystemPrompt,
  describeAssistantToolCall,
  renderAssistantMarkdown,
  runAssistantTurn,
  type AssistantConnectionConfig,
  type AssistantMessage,
  type AssistantPrefs,
  type AssistantSuggestion,
  type AssistantTable,
  type AssistantToolEffect,
  type AssistantVisual,
} from "@spoolsync/core/assistant";
import { readDisplaySettings } from "@spoolsync/web-shared/features/units/units";
import { t, type MessageKey } from "@spoolsync/web-shared/i18n";

import { loadLowStockPercent } from "../inventory/low-stock-storage";
import {
  AI_CHAT_FORGOTTEN_EVENT,
  AI_SETTINGS_CHANGED_EVENT,
  aiReadinessError,
  readAiApiKey,
  readAiConfig,
  readAssistantPrefs,
  resolveAiModel,
  saveAssistantPrefs,
} from "./ai-settings";
import { requestAiCompletion, fetchAiModels, type AiModelOption } from "./ai-transport";
import { parseStoredChat, trimTranscript } from "./chat-storage";
import { runSpoolSyncAssistantTool, type AssistantRuntimeContext } from "./tools-runtime";

export type AssistantChatEntry =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: string & "assistant"; text: string; html: string }
  | {
      id: string;
      kind: "tool";
      callId: string;
      label: string;
      status: "running" | "done" | "error" | "declined";
      detail?: string;
    }
  | {
      id: string;
      kind: "confirm";
      callId: string;
      text: string;
      effect: AssistantToolEffect;
      status: "pending" | "approved" | "declined";
    }
  | { id: string; kind: "table"; table: AssistantTable }
  | { id: string; kind: "visual"; visual: AssistantVisual }
  | { id: string; kind: "error"; text: string };

const CHAT_STORAGE_KEY = "spoolsync:ai:chat:v1";
const MAX_STORED_ENTRIES = 60;
const MAX_STORED_TRANSCRIPT = 40;

const TOOL_LABELS: Record<string, MessageKey> = {
  get_status: "app.ai.tool.get_status",
  list_spools: "app.ai.tool.list_spools",
  inventory_stats: "app.ai.tool.inventory_stats",
  health_report: "app.ai.tool.health_report",
  reorder_list: "app.ai.tool.reorder_list",
  find_duplicates: "app.ai.tool.find_duplicates",
  sync_review_status: "app.ai.tool.sync_review_status",
  get_organize_summary: "app.ai.tool.get_organize_summary",
  list_organize_spools: "app.ai.tool.list_organize_spools",
  suggest_organize_spot: "app.ai.tool.suggest_organize_spot",
  move_organize_spool: "app.ai.tool.move_organize_spool",
  decide_organize_spool: "app.ai.tool.decide_organize_spool",
  arrange_organize_spools: "app.ai.tool.arrange_organize_spools",
  make_table: "app.ai.tool.make_table",
  show_visual: "app.ai.tool.show_visual",
  export_inventory_csv: "app.ai.tool.export_inventory_csv",
  navigate_app: "app.ai.tool.navigate_app",
  open_ui_overlay: "app.ai.tool.open_ui_overlay",
  list_settings: "app.ai.tool.list_settings",
  update_settings: "app.ai.tool.update_settings",
  load_sample_data: "app.ai.tool.load_sample_data",
  stage_health_fix: "app.ai.tool.stage_health_fix",
  accept_all_suggestions: "app.ai.tool.accept_all_suggestions",
  clear_inventories: "app.ai.tool.clear_inventories",
};

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function triggerDownload(filename: string, content: string, mimeType: string): void {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Ignore in non-DOM environments.
  }
}

export class AssistantChatStore {
  open = $state(false);
  entries = $state<AssistantChatEntry[]>([]);
  busy = $state(false);
  thinking = $state<string | null>(null);
  config = $state<AssistantConnectionConfig>(readAiConfig());
  apiKey = $state<string>(readAiApiKey());
  prefs = $state<AssistantPrefs>(readAssistantPrefs());
  models = $state<AiModelOption[]>([]);
  modelsLoading = $state(false);
  modelsError = $state<string | null>(null);

  private transcript: AssistantMessage[] = [];
  private abortController: AbortController | null = null;
  private confirmations = new Map<string, (approved: boolean) => void>();
  private runtimeProvider: (() => AssistantRuntimeContext) | null = null;
  private chatGeneration = 0;
  /** Bumped when the connection changes, so a model list fetched with the old one is dropped. */
  private modelsRevision = 0;

  constructor() {
    this.restoreChat();
    if (typeof document !== "undefined") {
      document.addEventListener(AI_SETTINGS_CHANGED_EVENT, () => this.refreshSettings());
      // Saved chat data was forgotten: drop the open conversation too, or the next send would restore it.
      document.addEventListener(AI_CHAT_FORGOTTEN_EVENT, () => this.discardChat());
    }
  }

  bindRuntime(provider: () => AssistantRuntimeContext): void {
    this.runtimeProvider = provider;
  }

  refreshSettings(): void {
    const nextConfig = readAiConfig();
    const nextApiKey = readAiApiKey();
    const connectionChanged =
      nextConfig.provider !== this.config.provider ||
      nextConfig.baseUrl !== this.config.baseUrl ||
      nextApiKey !== this.apiKey;
    this.config = nextConfig;
    this.apiKey = nextApiKey;
    this.prefs = readAssistantPrefs();
    if (connectionChanged) {
      this.modelsRevision += 1;
      this.modelsLoading = false;
      this.models = [];
      this.modelsError = null;
    }
  }

  async refreshModels(): Promise<void> {
    if (this.modelsLoading || this.config.provider === "none") return;
    const revision = ++this.modelsRevision;
    this.modelsLoading = true;
    this.modelsError = null;
    try {
      const models = await fetchAiModels(this.config, this.apiKey);
      if (revision === this.modelsRevision) this.models = models;
    } catch (error) {
      if (revision === this.modelsRevision)
        this.modelsError = error instanceof Error ? error.message : String(error);
    } finally {
      if (revision === this.modelsRevision) this.modelsLoading = false;
    }
  }

  get activeModel(): string {
    return resolveAiModel(this.config, this.prefs);
  }

  get readinessError(): string | null {
    return aiReadinessError(this.config, this.apiKey, this.prefs);
  }

  get suggestions(): AssistantSuggestion[] {
    const ctx = this.runtimeProvider?.();
    return buildAssistantSuggestions({
      totalSpools: ctx?.inventories.reduce((sum, inv) => sum + inv.spools.length, 0) ?? 0,
      loadedSourcesCount: ctx?.inventories.length ?? 0,
    });
  }

  toggle(): void {
    this.open = !this.open;
  }

  updatePrefs(patch: Partial<AssistantPrefs>): void {
    this.prefs = saveAssistantPrefs(patch);
  }

  resolveConfirmation(callId: string, approved: boolean): void {
    const resolver = this.confirmations.get(callId);
    if (!resolver) return;
    this.confirmations.delete(callId);
    this.entries = this.entries.map((entry) =>
      entry.kind === "confirm" && entry.callId === callId
        ? { ...entry, status: approved ? "approved" : "declined" }
        : entry,
    );
    resolver(approved);
  }

  stop(): void {
    this.abortController?.abort();
    for (const callId of this.confirmations.keys()) {
      this.resolveConfirmation(callId, false);
    }
  }

  /** Drops the open conversation without saving, because its saved copy was just forgotten. */
  discardChat(): void {
    this.chatGeneration += 1;
    this.stop();
    this.entries = [];
    this.transcript = [];
  }

  clear(): void {
    this.chatGeneration += 1;
    this.stop();
    this.entries = [];
    this.transcript = [];
    this.persistChat();
  }

  async send(rawText: string): Promise<void> {
    const text = rawText.trim();
    if (!text || this.busy) return;
    this.refreshSettings();
    const readiness = this.readinessError;
    if (readiness) {
      this.entries = [
        ...this.entries,
        { id: nextId("user"), kind: "user", text },
        { id: nextId("err"), kind: "error", text: readiness },
      ];
      return;
    }

    const config = { ...this.config };
    const apiKey = this.apiKey;
    const modelOverride = this.prefs.model;
    const userMsg: AssistantMessage = { role: "user", content: text };
    const generation = this.chatGeneration;
    this.transcript = [...this.transcript, userMsg];
    this.entries = [...this.entries, { id: nextId("user"), kind: "user", text }];
    this.busy = true;
    this.thinking = "Thinking…";
    const abort = new AbortController();
    this.abortController = abort;

    // Built once per turn: Anthropic rejects a tool loop whose system prompt changes under it.
    let system: string | undefined;

    try {
      const added = await runAssistantTurn(this.transcript, {
        tools: ASSISTANT_TOOLS,
        signal: abort.signal,
        complete: async (messages, signal) => {
          const ctx = this.runtimeProvider?.();
          const totalSpools =
            ctx?.inventories.reduce((sum, inv) => sum + inv.spools.length, 0) ?? 0;
          system ??= buildAssistantSystemPrompt({
            route: ctx?.route ?? "inventory",
            loadedSources: ctx?.inventories.map((inv) => inv.source) ?? [],
            totalSpools,
            lowStockPercent: loadLowStockPercent(),
            weightUnit: readDisplaySettings().weightUnit,
          });
          return await requestAiCompletion({
            config,
            apiKey,
            modelOverride,
            system,
            messages,
            tools: ASSISTANT_TOOLS,
            signal,
          });
        },
        runTool: async (call) => {
          const ctx = this.runtimeProvider?.();
          if (!ctx) return { ok: false, error: "App runtime is not ready." };
          const result = await runSpoolSyncAssistantTool(call, ctx);
          if (generation === this.chatGeneration && result.ok && result.download) {
            triggerDownload(
              result.download.filename,
              result.download.content,
              result.download.mimeType,
            );
          }
          return result;
        },
        confirm: (call, tool) =>
          new Promise<boolean>((resolve) => {
            if (generation !== this.chatGeneration) {
              resolve(false);
              return;
            }
            this.confirmations.set(call.id, resolve);
            this.entries = [
              ...this.entries,
              {
                id: nextId("confirm"),
                kind: "confirm",
                callId: call.id,
                text: describeAssistantToolCall(call),
                effect: tool.effect,
                status: "pending",
              },
            ];
          }),
        onEvent: (event) => {
          if (generation !== this.chatGeneration) return;
          if (event.type === "thinking") {
            this.thinking = t(event.afterTools ? "app.ai.reviewing" : "app.ai.thinking");
          } else if (event.type === "message" && event.message.role === "assistant") {
            if (event.message.content.trim()) {
              this.entries = [
                ...this.entries,
                {
                  id: nextId("asst"),
                  kind: "assistant",
                  text: event.message.content,
                  html: renderAssistantMarkdown(event.message.content),
                },
              ];
            }
          } else if (event.type === "tool-start") {
            this.thinking = TOOL_LABELS[event.call.name]
              ? t(TOOL_LABELS[event.call.name]!)
              : t("app.ai.running", { name: event.call.name });
            this.entries = [
              ...this.entries,
              {
                id: nextId("tool"),
                kind: "tool",
                callId: event.call.id,
                label: TOOL_LABELS[event.call.name]
                  ? t(TOOL_LABELS[event.call.name]!)
                  : event.call.name,
                status: "running",
              },
            ];
          } else if (event.type === "tool-end") {
            const status = event.declined ? "declined" : event.result.ok ? "done" : "error";
            this.entries = this.entries.map((entry) =>
              entry.kind === "tool" && entry.callId === event.call.id
                ? {
                    ...entry,
                    status,
                    ...(event.result.error ? { detail: event.result.error } : {}),
                  }
                : entry,
            );
          } else if (event.type === "table") {
            this.entries = [
              ...this.entries,
              { id: nextId("tbl"), kind: "table", table: event.table },
            ];
          } else if (event.type === "visual") {
            this.entries = [
              ...this.entries,
              { id: nextId("vis"), kind: "visual", visual: event.visual },
            ];
          }
        },
      });
      if (generation === this.chatGeneration) {
        this.transcript = trimTranscript([...this.transcript, ...added], MAX_STORED_TRANSCRIPT);
      }
    } catch (error) {
      if (generation === this.chatGeneration && !(error instanceof AssistantAbortedError)) {
        this.entries = [
          ...this.entries,
          {
            id: nextId("err"),
            kind: "error",
            text: error instanceof Error ? error.message : String(error),
          },
        ];
      }
    } finally {
      if (this.abortController === abort) this.abortController = null;
      this.busy = false;
      this.thinking = null;
      if (generation === this.chatGeneration) this.persistChat();
    }
  }

  private persistChat(): void {
    try {
      const trimmedEntries = this.entries
        .filter((entry) => entry.kind !== "tool" || entry.status !== "running")
        .slice(-MAX_STORED_ENTRIES);
      window.sessionStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({ entries: trimmedEntries, transcript: this.transcript }),
      );
    } catch {
      // Ignore storage errors.
    }
  }

  private restoreChat(): void {
    try {
      const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
      if (!raw) return;
      const { entries, transcript } = parseStoredChat(raw);
      this.entries = entries;
      this.transcript = transcript;
    } catch {
      // Ignore corrupt session data.
    }
  }
}

export const assistantChat = new AssistantChatStore();
