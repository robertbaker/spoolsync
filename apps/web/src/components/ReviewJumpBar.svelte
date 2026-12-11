<script lang="ts">
  import { jumpBarSummary } from "~/scripts/sync/jump-bar";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { pending, changes, services, onReviewMatches, onReviewPlan }: {
    /** Possible matches still waiting for an answer. */
    pending: number;
    /** Planned changes, and the services they touch. */
    changes: number;
    services: number;
    onReviewMatches: () => void;
    onReviewPlan: () => void;
  } = $props();
</script>

{#if pending || changes}
  <div class="apply-sticky review-jump-bar" role="region" aria-label="Sync progress">
    <p aria-live="polite">{jumpBarSummary({ pending, changes, services })}</p>
    <div class="button-row">
      {#if pending}<ButtonRoot class="button secondary" onclick={onReviewMatches}>Review matches</ButtonRoot>{/if}
      {#if changes}<ButtonRoot class="button" onclick={onReviewPlan}>Review plan</ButtonRoot>{/if}
    </div>
  </div>
{/if}

<style>
  .review-jump-bar { margin-block-start:24px; }
  p { margin:0; flex:1 1 220px; min-inline-size:0; color:var(--muted); font-size:13px; }
  @media (max-width:600px) { .button-row { flex:1 1 100%; } .button-row :global(.button) { flex:1 1 0; } }
  @media print { .review-jump-bar { display:none; } }
</style>
