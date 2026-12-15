<script lang="ts">
  import { currentLocale, tr } from "../../i18n";
  import { jumpBarSummary } from "./jump-bar";
  import { ButtonRoot } from "../../components/starwind-primitives/button";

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
  <div class="apply-sticky review-jump-bar" role="region" aria-label={tr("app.rev.jump")}>
    <p aria-live="polite">{(currentLocale(), jumpBarSummary({ pending, changes, services }))}</p>
    <div class="button-row">
      {#if pending}<ButtonRoot class="button secondary" onclick={onReviewMatches}>{tr("app.rev.jump.matches")}</ButtonRoot>{/if}
      {#if changes}<ButtonRoot class="button" onclick={onReviewPlan}>{tr("app.rev.jump.plan")}</ButtonRoot>{/if}
    </div>
  </div>
{/if}

<style>
  .review-jump-bar { margin-block-start:24px; }
  p { margin:0; flex:1 1 220px; min-inline-size:0; color:var(--muted); font-size:13px; }
  @media (max-width:600px) { .button-row { flex:1 1 100%; } .button-row :global(.button) { flex:1 1 0; } }
  @media print { .review-jump-bar { display:none; } }
</style>
