<script lang="ts">
  import type { AssistantVisual } from "@spoolsync/core/assistant";

  let { visual }: { visual: AssistantVisual } = $props();

  const maxBar = $derived(
    visual.kind === "bars" ? Math.max(1, ...visual.bars.map((bar) => bar.value)) : 1,
  );
</script>

<section class="visual-card" aria-label={visual.title}>
  <header class="visual-head">
    <h4>{visual.title}</h4>
    {#if visual.subtitle}
      <p>{visual.subtitle}</p>
    {/if}
  </header>

  {#if visual.kind === "metrics"}
    <div class="metrics-grid">
      {#each visual.metrics as metric, idx (idx)}
        <div class="metric-tile">
          <span class="metric-label">{metric.label}</span>
          <strong class="metric-value">{metric.value}</strong>
          {#if metric.detail}
            <span class="metric-detail">{metric.detail}</span>
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <ul class="bars-list">
      {#each visual.bars as bar, idx (idx)}
        {@const pct = bar.value <= 0 ? 0 : Math.max(3, Math.round((bar.value / maxBar) * 100))}
        <li>
          <div class="bar-meta">
            <span class="bar-label">{bar.label}</span>
            <span class="bar-value">
              {bar.valueLabel ?? `${bar.value}${visual.unit ? ` ${visual.unit}` : ""}`}
            </span>
          </div>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" style:inline-size={`${pct}%`}></div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .visual-card {
    background: var(--surface-elevated);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    padding: 0.85rem;
    display: grid;
    gap: 0.7rem;
    box-shadow: var(--shadow-xs);
  }
  .visual-head h4 {
    margin: 0;
    color: var(--ink);
    font-size: 0.85rem;
    font-weight: 680;
    letter-spacing: -0.015em;
  }
  .visual-head p {
    margin: 0.2rem 0 0;
    font-size: 0.75rem;
    line-height: 1.45;
    color: var(--muted);
  }
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    gap: 0.5rem;
  }
  .metric-tile {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    padding: 0.55rem 0.65rem;
    display: grid;
    gap: 0.18rem;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }
  .metric-tile:hover {
    border-color: var(--line-strong);
  }
  .metric-label {
    font-size: 0.72rem;
    font-weight: 560;
    color: var(--muted);
  }
  .metric-value {
    color: var(--ink);
    font-size: 1.02rem;
    font-weight: 720;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .metric-detail {
    font-size: 0.7rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .bars-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.55rem;
  }
  .bar-meta {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
    font-size: 0.78rem;
    margin-block-end: 0.25rem;
  }
  .bar-label {
    color: var(--ink);
    font-weight: 560;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar-value {
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 580;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .bar-track {
    block-size: 0.5rem;
    border-radius: 999px;
    background: var(--surface-sunken);
    border: 1px solid color-mix(in oklab, var(--line) 75%, transparent);
    overflow: hidden;
  }
  .bar-fill {
    block-size: 100%;
    border-radius: 999px;
    background: var(--primary);
  }
  @media (prefers-reduced-motion: no-preference) {
    .bar-fill {
      transition: inline-size 260ms var(--ease-out);
    }
  }
</style>
