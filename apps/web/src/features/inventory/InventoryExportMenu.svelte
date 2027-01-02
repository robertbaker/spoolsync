<script lang="ts">
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";

  let {
    showReorder,
    onExportView,
    onDownloadAll,
    onCopyReorder,
  }: {
    showReorder: boolean;
    onExportView: (format: "csv" | "json") => void;
    onDownloadAll: () => void;
    onCopyReorder: () => void;
  } = $props();

  let open = $state(false);
  let root = $state<HTMLDivElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);

  function run(action: () => void): void {
    open = false;
    trigger?.focus({ preventScroll: true });
    action();
  }

  function closeOnEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    open = false;
    trigger?.focus();
  }

  function closeOnOutsideClick(event: MouseEvent): void {
    if (open && event.target instanceof Node && root && !root.contains(event.target)) open = false;
  }
</script>

<svelte:document onclick={closeOnOutsideClick} />

<Collapsible.Root class="export-menu" bind:open ref={(el) => (root = el)} onkeydown={closeOnEscape}>
  <Collapsible.Trigger class="tool-button" ref={(el) => (trigger = el)}>
    {tr("table.export")} <span aria-hidden="true">▾</span>
  </Collapsible.Trigger>
  <Collapsible.Panel class="export-panel" role="group" aria-label={tr("table.export")}>
    <p>{tr("table.export.hint")}</p>
    <button type="button" onclick={() => run(() => onExportView("csv"))}>
      {tr("table.export.csv")}
    </button>
    <button type="button" onclick={() => run(() => onExportView("json"))}>
      {tr("table.export.json")}
    </button>
    <button type="button" onclick={() => run(onDownloadAll)}>{tr("app.inv.downloadAll")}</button>
    {#if showReorder}
      <button type="button" onclick={() => run(onCopyReorder)}>{tr("app.inv.copyReorder")}</button>
    {/if}
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.export-menu) {
    position: relative;
  }
  :global(.export-panel) {
    position: absolute;
    z-index: 20;
    inset-block-start: calc(100% + 6px);
    inset-inline-start: 0;
    display: grid;
    gap: 2px;
    min-inline-size: 240px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-md);
  }
  :global(.export-panel[hidden]) {
    display: none;
  }
  :global(.export-panel) p {
    margin: 0 0 4px;
    padding-inline: 8px;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.4;
  }
  :global(.export-panel) button {
    padding: 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    text-align: start;
    cursor: pointer;
  }
  :global(.export-panel) button:hover {
    background: var(--secondary);
  }
  :global(.export-panel) button:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  @media (max-width: 540px) {
    :global(.export-panel) {
      inset-inline-start: auto;
      inset-inline-end: 0;
    }
  }
</style>
