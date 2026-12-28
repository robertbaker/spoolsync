<script lang="ts">
  import { tr } from "../../i18n";
  let {
    label,
    value,
    onSearch,
  }: {
    label: string;
    value: string;
    onSearch: (value: string) => void;
  } = $props();

  let input = $state<HTMLInputElement>();

  /** The clear button disappears once the box is empty, so focus moves back to the box. */
  function clear(): void {
    onSearch("");
    input?.focus();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && value) {
      event.preventDefault();
      onSearch("");
    }
  }
</script>

<label class="preview-search">
  <span class="sr-only">{label}</span>
  <input
    bind:this={input}
    type="search"
    enterkeyhint="search"
    autocomplete="off"
    placeholder={tr("app.inv.search")}
    {value}
    oninput={(event) => onSearch(event.currentTarget.value)}
    onkeydown={handleKeydown}
  />
  {#if value}
    <button type="button" class="clear-search" aria-label={tr("app.ws.clear")} onclick={clear}>
      ×
    </button>
  {/if}
</label>

<style>
  .preview-search {
    position: relative;
    display: block;
    min-inline-size: 0;
  }
  input {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    inline-size: 100%;
    min-block-size: 40px;
    padding-inline: 12px 36px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  input:hover {
    border-color: var(--line-strong);
  }
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .clear-search {
    position: absolute;
    inset-block: 50%;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    display: grid;
    place-items: center;
    inline-size: 28px;
    block-size: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 16px;
    cursor: pointer;
  }
  .clear-search:hover {
    background: var(--secondary);
    color: var(--ink);
  }
</style>
