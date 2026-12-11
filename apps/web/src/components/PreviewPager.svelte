<script lang="ts">
  import { ButtonRoot } from "./starwind-primitives/button";

  let { count, total, label, more, onMore, onAll, suffix = "" }: {
    count: number;
    total: number;
    label: string;
    more: string;
    onMore: () => void;
    onAll?: () => void;
    suffix?: string;
  } = $props();
</script>

<div class="pager">
  <p role="status">Showing {Math.min(count, total)} of {total} {label}{suffix}.</p>
  {#if count < total}
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={onMore}>{more}</ButtonRoot>
      {#if onAll}<ButtonRoot class="button secondary" onclick={onAll}>Show all {total}</ButtonRoot>{/if}
    </div>
  {/if}
</div>

<style>
  .pager { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 12px; padding-block-start: 8px; }
  p { margin: 0; color: var(--muted); font-size: 13px; }
</style>
