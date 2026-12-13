<script lang="ts">
  import { tr } from "../lib/i18n";
  let { label, value, onSearch }: {
    label: string;
    value: string;
    onSearch: (value: string) => void;
  } = $props();
</script>

<label>
  <span class="sr-only">{label}</span>
  <input type="search" placeholder={tr("app.inv.search")} {value} oninput={(event) => onSearch(event.currentTarget.value)} />
</label>

<style>
  label { display: block; min-inline-size: 0; }
  input {
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    inline-size: 100%;
    min-block-size: 44px;
    padding-inline: 12px;
  }
</style>
