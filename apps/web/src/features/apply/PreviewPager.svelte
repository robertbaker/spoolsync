<script lang="ts">
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let {
    count,
    total,
    status,
    more,
    onMore,
    onAll,
  }: {
    count: number;
    total: number;
    /** The "Showing 8 of 9 …" sentence, already in the current language. */
    status: string;
    more: string;
    onMore: () => void;
    onAll?: () => void;
  } = $props();

  let statusLine = $state<HTMLParagraphElement>();
  const hasMore = $derived(count < total);

  // Activating the last "show more" removes the focused button; keep focus in the list's footer.
  // Only a change from "more" to "all shown" counts, so a pager that mounts complete takes no focus.
  // svelte-ignore state_referenced_locally
  let hadMore = hasMore;
  $effect(() => {
    const had = hadMore;
    hadMore = hasMore;
    if (
      had &&
      !hasMore &&
      (document.activeElement === document.body || document.activeElement === null)
    ) {
      statusLine?.focus({ preventScroll: true });
    }
  });
</script>

<div class="pager">
  <p role="status" tabindex="-1" bind:this={statusLine}>{status}</p>
  {#if hasMore}
    <div class="button-row">
      <ButtonRoot class="button secondary" onclick={onMore}>{more}</ButtonRoot>
      {#if onAll}
        <ButtonRoot class="button secondary" onclick={onAll}>
          {tr("app.pager.all", { total })}
        </ButtonRoot>
      {/if}
    </div>
  {/if}
</div>

<style>
  .pager {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding-block-start: 0.65rem;
    border-block-start: 1px solid color-mix(in oklab, var(--line) 75%, transparent);
  }

  p {
    margin: 0;
    border-radius: var(--radius-sm);
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 560;
    font-variant-numeric: tabular-nums;
  }

  p:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ring);
  }
</style>
