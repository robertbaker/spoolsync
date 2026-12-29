<script lang="ts">
  import {
    ASSISTANT_PROVIDERS,
    ASSISTANT_PROVIDER_IDS,
    type AssistantProviderId,
  } from "@spoolsync/core/assistant";
  import { onDestroy } from "svelte";

  import { tr } from "../../i18n";
  import {
    clearAiApiKey,
    readAiApiKey,
    readAiConfig,
    saveAiApiKey,
    saveAiConfig,
  } from "./ai-settings";
  import { fetchAiModels, testAiConnection, type AiModelOption } from "./ai-transport";

  let { storageRevision = 0 }: { storageRevision?: number } = $props();

  let config = $state(readAiConfig());
  let apiKey = $state(readAiApiKey());
  let showKey = $state(false);
  let testing = $state(false);
  let testStatus = $state<{ ok: boolean; text: string } | null>(null);
  let models = $state<AiModelOption[]>([]);
  let loadingModels = $state(false);
  let modelsError = $state("");

  $effect(() => {
    void storageRevision;
    config = readAiConfig();
    apiKey = readAiApiKey();
  });

  // The variable sits in <code>, so the sentence is split around it.
  const ollamaParts = $derived(tr("app.ai.ollama", { setting: "\u0000" }).split("\u0000"));
  const meta = $derived(ASSISTANT_PROVIDERS[config.provider]);

  let testAttempt = 0;
  let modelsAttempt = 0;

  onDestroy(() => {
    testAttempt += 1;
    modelsAttempt += 1;
  });

  function invalidateAiRequests(): void {
    testAttempt += 1;
    modelsAttempt += 1;
    testing = false;
    loadingModels = false;
  }

  function onProviderChange(event: Event): void {
    invalidateAiRequests();
    const provider = (event.currentTarget as HTMLSelectElement).value as AssistantProviderId;
    const nextMeta = ASSISTANT_PROVIDERS[provider];
    config = saveAiConfig({
      provider,
      baseUrl: nextMeta.defaultBaseUrl,
      model: "",
    });
    apiKey = readAiApiKey();
    models = [];
    modelsError = "";
    testStatus = null;
  }

  function onBaseUrlInput(event: Event): void {
    invalidateAiRequests();
    const baseUrl = (event.currentTarget as HTMLInputElement).value;
    config = saveAiConfig({ ...config, baseUrl });
    models = [];
    modelsError = "";
    testStatus = null;
  }

  function onModelInput(event: Event): void {
    testAttempt += 1;
    testing = false;
    const model = (event.currentTarget as HTMLInputElement).value;
    config = saveAiConfig({ ...config, model });
    testStatus = null;
  }

  function onApiKeyInput(event: Event): void {
    invalidateAiRequests();
    apiKey = (event.currentTarget as HTMLInputElement).value;
    saveAiApiKey(apiKey);
    models = [];
    modelsError = "";
    testStatus = null;
  }

  function clearKey(): void {
    invalidateAiRequests();
    apiKey = "";
    clearAiApiKey();
    models = [];
    modelsError = "";
    testStatus = null;
  }

  async function runTest(): Promise<void> {
    if (testing) return;
    const attempt = ++testAttempt;
    testing = true;
    testStatus = null;
    try {
      const result = await testAiConnection(config, apiKey);
      if (attempt !== testAttempt) return;
      testStatus = result.ok
        ? { ok: true, text: tr("app.ai.connected", { reply: result.reply }) }
        : { ok: false, text: result.error };
    } finally {
      if (attempt === testAttempt) testing = false;
    }
  }

  async function loadModels(): Promise<void> {
    if (loadingModels) return;
    const attempt = ++modelsAttempt;
    loadingModels = true;
    modelsError = "";
    try {
      const next = await fetchAiModels(config, apiKey);
      if (attempt !== modelsAttempt) return;
      models = next;
      if (!models.length) modelsError = tr("app.ai.noModels");
    } catch (error) {
      if (attempt !== modelsAttempt) return;
      modelsError = error instanceof Error ? error.message : String(error);
    } finally {
      if (attempt === modelsAttempt) loadingModels = false;
    }
  }
</script>

<section class="settings-section" aria-labelledby="ai-settings-title">
  <div class="section-intro">
    <h2 id="ai-settings-title">{tr("app.ai.title")}</h2>
    <p>
      {tr("app.ai.settingsIntro")}
    </p>
  </div>

  <div class="field">
    <label class="field-label" for="ai-provider">{tr("app.ai.provider")}</label>
    <select id="ai-provider" value={config.provider} onchange={onProviderChange}>
      {#each ASSISTANT_PROVIDER_IDS as id (id)}
        <option value={id}>{ASSISTANT_PROVIDERS[id].label}</option>
      {/each}
    </select>
  </div>

  {#if config.provider !== "none"}
    {#if meta.requiresApiKey || config.provider === "custom"}
      <div class="field">
        <label class="field-label" for="ai-api-key">
          {meta.requiresApiKey ? tr("app.ai.key") : tr("app.ai.keyOptional")}
        </label>
        <div class="input-row">
          <input
            id="ai-api-key"
            type={showKey ? "text" : "password"}
            value={apiKey}
            autocomplete="off"
            placeholder={tr("app.ai.pasteKey")}
            oninput={onApiKeyInput}
          />
          <button type="button" class="secondary-btn" onclick={() => (showKey = !showKey)}>
            {showKey ? tr("app.ai.hide") : tr("app.ai.show")}
          </button>
          {#if apiKey}
            <button type="button" class="secondary-btn" onclick={clearKey}>
              {tr("app.ai.clear")}
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <div class="field">
      <label class="field-label" for="ai-model">{tr("app.ai.defaultModel")}</label>
      <div class="input-row">
        <input
          id="ai-model"
          type="text"
          list="ai-model-options"
          value={config.model}
          placeholder={meta.modelPlaceholder || tr("app.ai.modelId")}
          oninput={onModelInput}
        />
        <button type="button" class="secondary-btn" disabled={loadingModels} onclick={loadModels}>
          {loadingModels ? tr("app.ai.loading") : tr("app.ai.fetchModels")}
        </button>
      </div>
      {#if models.length}
        <datalist id="ai-model-options">
          {#each models as m (m.id)}
            <option value={m.id}>{m.label}</option>
          {/each}
        </datalist>
      {/if}
      {#if modelsError}
        <p class="status-err">{modelsError}</p>
      {/if}
      <p class="hint">
        {tr("app.ai.modelHint", { model: meta.defaultModel || tr("app.ai.providerDefault") })}
      </p>
    </div>

    {#if meta.allowsCustomBaseUrl}
      <div class="field">
        <label class="field-label" for="ai-base-url">{tr("app.ai.baseUrl")}</label>
        <input
          id="ai-base-url"
          type="url"
          inputmode="url"
          autocomplete="url"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          value={config.baseUrl}
          placeholder={meta.defaultBaseUrl}
          oninput={onBaseUrlInput}
        />
        {#if config.provider === "ollama"}
          <p class="hint">{ollamaParts[0]}<code>OLLAMA_ORIGINS=*</code>{ollamaParts[1]}</p>
        {/if}
      </div>
    {/if}

    <div class="test-row">
      <button type="button" class="secondary-btn" disabled={testing} onclick={runTest}>
        {testing ? tr("app.ai.testing") : tr("app.ai.test")}
      </button>
      {#if testStatus}
        <p class={testStatus.ok ? "status-ok" : "status-err"} role="status">
          {testStatus.text}
        </p>
      {/if}
    </div>
  {/if}
</section>

<style>
  h2,
  p {
    margin: 0;
  }
  h2 {
    color: var(--ink);
    font-size: 1.08rem;
    font-weight: 700;
    letter-spacing: -0.025em;
  }
  .settings-section {
    border-block-start: 1px solid var(--line);
    padding-block: 1.5rem;
  }
  .section-intro p {
    color: var(--muted);
    font-size: 0.92rem;
    line-height: 1.55;
    margin-block-start: 0.5rem;
  }
  .field {
    margin-block-start: 1.15rem;
  }
  .field-label {
    display: block;
    color: var(--ink);
    font-size: 0.84rem;
    font-weight: 640;
    letter-spacing: -0.01em;
    margin-block-end: 0.45rem;
  }
  select,
  input {
    background: var(--surface-elevated);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    color: var(--ink);
    corner-shape: squircle;
    font: inherit;
    font-size: 0.9rem;
    max-inline-size: 100%;
    min-block-size: 42px;
    padding: 0.5rem 0.8rem;
    inline-size: min(26rem, 100%);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  select:hover,
  input:hover {
    border-color: color-mix(in oklab, var(--primary) 42%, var(--line-strong));
  }
  select:focus-visible,
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-xs);
  }
  .input-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .input-row input {
    flex: 1 1 14rem;
  }
  .secondary-btn {
    background: var(--surface-elevated);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    color: var(--ink);
    corner-shape: squircle;
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    min-block-size: 42px;
    padding-inline: 0.95rem;
    box-shadow: var(--shadow-xs);
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      scale 140ms var(--ease-out);
  }
  .secondary-btn:hover:not(:disabled) {
    background: var(--surface-subtle);
    border-color: color-mix(in oklab, var(--ink) 26%, var(--line-strong));
    box-shadow: var(--shadow-sm);
  }
  .secondary-btn:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-xs);
  }
  .secondary-btn:disabled {
    opacity: 0.58;
    cursor: wait;
  }
  @media (prefers-reduced-motion: no-preference) {
    .secondary-btn:active:not(:disabled) {
      scale: 0.97;
    }
  }
  .hint {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.5;
    margin-block-start: 0.35rem;
  }
  .hint code {
    display: inline-block;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    padding: 0.05rem 0.35rem;
    color: var(--ink);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }
  .test-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-block-start: 1.2rem;
  }
  .status-ok,
  .status-err {
    display: inline-flex;
    align-items: center;
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    padding: 0.38rem 0.7rem;
    font-size: 0.82rem;
    font-weight: 560;
    line-height: 1.4;
  }
  .status-ok {
    border: 1px solid color-mix(in oklab, var(--success) 28%, transparent);
    background: color-mix(in oklab, var(--success) 10%, var(--paper));
    color: var(--success);
  }
  .status-err {
    border: 1px solid color-mix(in oklab, var(--danger) 28%, transparent);
    background: color-mix(in oklab, var(--danger) 10%, var(--paper));
    color: var(--danger);
    margin-block-start: 0.45rem;
  }
  .test-row .status-err {
    margin-block-start: 0;
  }
</style>
