<script lang="ts">
  /** A small color chip; the color is set as a style property, which the app's CSP allows. */
  let { hex, label = false }: { hex: string | null | undefined; label?: boolean } = $props();
</script>

<span class="chip"><span class="swatch" class:empty={!hex} style:background-color={hex ? `#${hex}` : undefined} aria-hidden="true"></span>{#if label && hex}<span>#{hex}</span>{/if}</span>

<style>
  .chip { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; }
  .swatch { inline-size: 18px; block-size: 18px; flex: none; border: 1px solid rgb(0 0 0 / 0.16); border-radius: 50%; }
  .swatch.empty { background: repeating-linear-gradient(45deg, var(--secondary) 0 3px, var(--paper) 3px 6px); }
</style>
