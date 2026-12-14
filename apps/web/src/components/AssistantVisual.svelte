<script lang="ts">
  import type { AssistantVisual } from "@spoolsync/core/assistant";

  let { visual }: { visual: AssistantVisual } = $props();

  const maxBar = $derived(
    visual.kind === "bars"
      ? Math.max(1, ...visual.bars.map((bar) => bar.value))
      : 1,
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
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    corner-shape: squircle;
    padding: 0.75rem;
    display: grid;
    gap: 0.65rem;
  }
  .visual-head h4 {
    margin: 0;
    font-size: 0.84rem;
    font-weight: 650;
  }
  .visual-head p {
    margin: 0.2rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    gap: 0.5rem;
  }
  .metric-tile {
    background: var(--canvas);
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 0.5rem 0.6rem;
    display: grid;
    gap: 0.15rem;
  }
  .metric-label {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .metric-value {
    font-size: 0.98rem;
    font-variant-numeric: tabular-nums;
  }
  .metric-detail {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .bars-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .bar-meta {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.78rem;
    margin-block-end: 0.2rem;
  }
  .bar-label {
    font-weight: 550;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar-value {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .bar-track {
    block-size: 0.45rem;
    border-radius: 999px;
    background: var(--canvas);
    overflow: hidden;
  }
  .bar-fill {
    block-size: 100%;
    border-radius: 999px;
    background: var(--primary);
  }
</style>
