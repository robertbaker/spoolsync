<script lang="ts">
  import { tr } from "../../i18n";
  /**
   * How to let this app reach a Spoolman server: the CORS setting for each kind of installation,
   * and what browsers do with plain http:// addresses from an HTTPS page.
   */
  let { envLine, expanded = false }: {
    /** `SPOOLMAN_CORS_ORIGIN=<origin>` from the diagnosis, or built from this page's origin. */
    envLine?: string;
    expanded?: boolean;
  } = $props();

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  const line = $derived(envLine ?? `SPOOLMAN_CORS_ORIGIN=${typeof location === "undefined" ? "" : location.origin}`);
  const origin = $derived(line.slice("SPOOLMAN_CORS_ORIGIN=".length));
  let copyStatus = $state("");

  async function copyLine(): Promise<void> {
    try {
      await navigator.clipboard.writeText(line);
      copyStatus = tr("app.help.copied");
    } catch {
      copyStatus = tr("app.help.copyFailed");
    }
  }
</script>

<Collapsible.Root class="setup-help" open={expanded}>
  <Collapsible.Trigger class="help-trigger">{tr("app.help.title")}</Collapsible.Trigger>
  <Collapsible.Panel class="help-body">
    <p><strong>{tr("app.help.corsLead")}</strong> {tr("app.help.corsText")}</p>
    <div class="copy-line">
      <code>{line}</code>
      <ButtonRoot class="copy-btn" onclick={() => void copyLine()}>{tr("app.help.copy")}</ButtonRoot>
    </div>
    <p class="copy-status" role="status">{copyStatus}</p>

    <Collapsible.Root class="install">
      <Collapsible.Trigger class="help-trigger">{tr("app.help.apply")}</Collapsible.Trigger>
      <Collapsible.Panel class="help-body">
        <p>{tr("app.help.steps")}</p>
        <p class="step">{tr("app.help.compose")}</p>
        <p>{tr("app.help.composeAdd")}</p>
        <pre><code>{`environment:\n  SPOOLMAN_CORS_ORIGIN: ${origin}`}</code></pre>
        <p>{tr("app.help.composeRecreate")}</p>
        <pre><code>docker compose up -d --no-deps spoolman</code></pre>
        <p><code>docker compose restart</code> {tr("app.help.composeRestart")}</p>
        <p class="step">{tr("app.help.run")}</p>
        <p>{tr("app.help.runAdd")}</p>
        <pre><code>-e {line}</code></pre>
        <p class="step">{tr("app.help.systemd")}</p>
        <p>{tr("app.help.systemdAdd")}</p>
        <pre><code>{`${line}\nsudo systemctl restart Spoolman`}</code></pre>
        <p class="step">{tr("app.help.source")}</p>
        <p>{tr("app.help.sourceText")}</p>
        <p>{tr("app.help.allowedHosts")}</p>
        <p>
          <a href="https://github.com/Donkie/Spoolman/wiki/Configuration" target="_blank" rel="noopener noreferrer">{tr("app.help.config")}</a>
          ·
          <a href="https://github.com/sherrmann/Spoolman-NG" target="_blank" rel="noopener noreferrer">{tr("app.help.ngDocs")}</a>
        </p>
      </Collapsible.Panel>
    </Collapsible.Root>

    <p><strong>{tr("app.help.httpLead")}</strong> {tr("app.help.httpText")}</p>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.setup-help) { border: 1px solid var(--line); border-radius: 10px; font-size: .8rem; }
  :global(.help-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; cursor: pointer; font: inherit; font-weight: 640; padding: .6rem .8rem; text-align: start; }
  :global(.help-trigger:focus-visible), :global(.copy-btn:focus-visible), a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.help-body) { display: grid; gap: .5rem; padding: 0 .8rem .8rem; }
  :global(.install) { background: var(--canvas); border: 1px solid var(--line); border-radius: 8px; }
  :global(.install) :global(.help-body) { padding-block-start: .2rem; }
  p { color: var(--muted); line-height: 1.5; margin: 0; }
  p strong, .step { color: var(--ink); font-weight: 650; }
  .copy-line { align-items: center; background: var(--canvas); border: 1px solid var(--line); border-radius: 6px; display: flex; gap: .5rem; padding: .35rem .35rem .35rem .65rem; }
  .copy-line code { flex: 1; min-inline-size: 0; overflow-x: auto; overscroll-behavior-x: contain; white-space: nowrap; }
  .copy-line :global(.copy-btn) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: .76rem; font-weight: 620; min-block-size: 34px; padding: .25rem .65rem; }
  .copy-status:empty { display: none; }
  pre { background: var(--paper); border: 1px solid var(--line); border-radius: 6px; margin: 0; overflow-x: auto; overscroll-behavior-x: contain; padding: .55rem .7rem; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .76rem; }
  a { color: var(--accent-text); }
</style>
