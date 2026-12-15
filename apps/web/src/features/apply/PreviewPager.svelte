<script lang="ts">
  import { tr } from "../../i18n";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

  let { count, total, status, more, onMore, onAll }: {
    count: number;
    total: number;
    /** The "Showing 8 of 9 …" sentence, already in the current language. */
    status: string;
    more: string;
    onMore: () => void;
    onAll?: () => void;
  } = $props();
</script>

<div class="pager">
  <p role="status">{status}</p>
  {#if count < total}
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={onMore}>{more}</ButtonRoot>
      {#if onAll}<ButtonRoot class="button secondary" onclick={onAll}>{tr("app.pager.all", { total })}</ButtonRoot>{/if}
    </div>
  {/if}
</div>

<style>
  .pager { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 12px; padding-block-start: 8px; }
  p { margin: 0; color: var(--muted); font-size: 13px; }
</style>
