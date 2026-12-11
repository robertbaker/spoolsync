<script lang="ts">
  /**
   * How to let this app reach a Spoolman server: the CORS setting for each kind of installation,
   * and what browsers do with plain http:// addresses from an HTTPS page.
   */
  let { envLine, expanded = false }: {
    /** `SPOOLMAN_CORS_ORIGIN=<origin>` from the diagnosis, or built from this page's origin. */
    envLine?: string;
    expanded?: boolean;
  } = $props();

  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  const line = $derived(envLine ?? `SPOOLMAN_CORS_ORIGIN=${typeof location === "undefined" ? "" : location.origin}`);
  const origin = $derived(line.slice("SPOOLMAN_CORS_ORIGIN=".length));
  let copyStatus = $state("");

  async function copyLine(): Promise<void> {
    try {
      await navigator.clipboard.writeText(line);
      copyStatus = "Copied.";
    } catch {
      copyStatus = "Copy failed. Select the line and copy it instead.";
    }
  }
</script>

<Collapsible.Root class="setup-help" open={expanded}>
  <Collapsible.Trigger class="help-trigger">Setup help: CORS and plain http:// addresses</Collapsible.Trigger>
  <Collapsible.Panel class="help-body">
    <p><strong>Allow this app (CORS).</strong> Spoolman only answers web origins it trusts. Add this line to its environment and restart the server:</p>
    <div class="copy-line">
      <code>{line}</code>
      <ButtonRoot class="copy-btn" onclick={() => void copyLine()}>Copy</ButtonRoot>
    </div>
    <p class="copy-status" role="status">{copyStatus}</p>

    <Collapsible.Root class="install">
      <Collapsible.Trigger class="help-trigger">Apply this setting to your installation</Collapsible.Trigger>
      <Collapsible.Panel class="help-body">
        <p>Run these steps on the server host (over SSH if it is another machine). Allow the exact origin shown above, including any port and without a trailing slash.</p>
        <p class="step">Docker Compose / Portainer stacks</p>
        <p>Add this under the service, keeping its image, volumes, ports, and other settings:</p>
        <pre><code>{`environment:\n  SPOOLMAN_CORS_ORIGIN: ${origin}`}</code></pre>
        <p>From the Compose directory, recreate the service (use your service name, such as spoolman-ng, and keep any --env-file or -f options):</p>
        <pre><code>docker compose up -d --no-deps spoolman</code></pre>
        <p><code>docker compose restart</code> does not pick up new environment variables. In Portainer, update and redeploy the stack after editing.</p>
        <p class="step">Docker run / container managers</p>
        <p>Add this environment flag, then recreate the container with the same data volume and options:</p>
        <pre><code>-e {line}</code></pre>
        <p class="step">Standalone Linux / systemd</p>
        <p>Add or update the line in the .env file (usually ~/Spoolman/.env), then restart the service (adjust the unit name if needed):</p>
        <pre><code>{`${line}\nsudo systemctl restart Spoolman`}</code></pre>
        <p class="step">Source / manual process</p>
        <p>Set the variable in the environment or .env file the server loads, then restart the process. The built-in scripts/start.sh launcher reads .env automatically.</p>
        <p>On Spoolman-NG, if SPOOLMAN_ALLOWED_HOSTS is set, make sure it still includes the server hostname. Then test again here.</p>
        <p>
          <a href="https://github.com/Donkie/Spoolman/wiki/Configuration" target="_blank" rel="noopener noreferrer">Configuration instructions</a>
          ·
          <a href="https://github.com/sherrmann/Spoolman-NG" target="_blank" rel="noopener noreferrer">Spoolman-NG documentation</a>
        </p>
      </Collapsible.Panel>
    </Collapsible.Root>

    <p><strong>Plain http:// on your home network.</strong> This app is served over HTTPS, so most browsers block plain http:// requests. Chrome, Edge, and other Chromium browsers (version 142 and later) allow local network requests: when asked to let this site access your local network, choose Allow. Firefox and Safari block mixed content, so use a Chromium browser or serve Spoolman over HTTPS.</p>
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
  .copy-line code { flex: 1; min-inline-size: 0; overflow-x: auto; white-space: nowrap; }
  .copy-line :global(.copy-btn) { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: .76rem; font-weight: 620; min-block-size: 34px; padding: .25rem .65rem; }
  .copy-status:empty { display: none; }
  pre { background: var(--paper); border: 1px solid var(--line); border-radius: 6px; margin: 0; overflow-x: auto; padding: .55rem .7rem; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .76rem; }
  a { color: var(--accent-text); }
</style>
