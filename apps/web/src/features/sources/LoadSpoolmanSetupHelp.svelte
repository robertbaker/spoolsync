<script lang="ts">
  import { tr } from "../../i18n";
  /**
   * How to let this app reach a Spoolman server: the CORS setting for each kind of installation,
   * and what browsers do with plain http:// addresses from an HTTPS page.
   */
  let {
    envLine,
    expanded = false,
  }: {
    /** `SPOOLMAN_CORS_ORIGIN=<origin>` from the diagnosis, or built from this page's origin. */
    envLine?: string;
    expanded?: boolean;
  } = $props();

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  const line = $derived(
    envLine ?? `SPOOLMAN_CORS_ORIGIN=${typeof location === "undefined" ? "" : location.origin}`,
  );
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
      <ButtonRoot class="copy-btn" onclick={() => void copyLine()}>
        {tr("app.help.copy")}
      </ButtonRoot>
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
          <a
            href="https://github.com/Donkie/Spoolman/wiki/Configuration"
            target="_blank"
            rel="noopener noreferrer"
          >
            {tr("app.help.config")}
          </a>
          ·
          <a
            href="https://github.com/sherrmann/Spoolman-NG"
            target="_blank"
            rel="noopener noreferrer"
          >
            {tr("app.help.ngDocs")}
          </a>
        </p>
      </Collapsible.Panel>
    </Collapsible.Root>

    <p><strong>{tr("app.help.httpLead")}</strong> {tr("app.help.httpText")}</p>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.setup-help) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    font-size: 0.8rem;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.setup-help:hover) {
    border-color: var(--line-strong);
  }
  :global(.help-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    padding: 0.65rem 0.85rem;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.help-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.help-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 1rem;
    font-weight: 600;
    flex: none;
  }
  :global(.help-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.help-trigger:focus-visible),
  :global(.copy-btn:focus-visible),
  a:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.help-body) {
    display: grid;
    gap: 0.55rem;
    padding: 0 0.85rem 0.85rem;
  }
  :global(.install) {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  :global(.install) :global(.help-body) {
    padding-block-start: 0.2rem;
  }
  p {
    color: var(--muted);
    line-height: 1.5;
    margin: 0;
  }
  p strong,
  .step {
    color: var(--ink);
    font-weight: 660;
  }
  .copy-line {
    align-items: center;
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-xs);
    display: flex;
    gap: 0.5rem;
    padding: 0.35rem 0.35rem 0.35rem 0.7rem;
  }
  .copy-line code {
    flex: 1;
    min-inline-size: 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    white-space: nowrap;
    color: var(--ink);
  }
  .copy-line :global(.copy-btn) {
    background: var(--surface-subtle);
    border: 1px solid var(--line-strong);
    border-radius: calc(var(--radius-sm) - 2px);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 640;
    min-block-size: 32px;
    padding: 0.2rem 0.7rem;
    transition:
      background-color 140ms var(--ease-out),
      border-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  .copy-line :global(.copy-btn:hover) {
    background: var(--accent-soft);
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    color: var(--accent-text);
  }
  .copy-status {
    color: var(--success);
    font-weight: 600;
  }
  .copy-status:empty {
    display: none;
  }
  pre {
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    margin: 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    padding: 0.55rem 0.7rem;
  }
  code {
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.76rem;
  }
  a {
    color: var(--accent-text);
    font-weight: 600;
    text-underline-offset: 2px;
  }
</style>
