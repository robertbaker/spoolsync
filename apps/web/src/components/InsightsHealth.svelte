<script lang="ts">
  import type { HealthScore } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "./starwind-primitives/button";

  import { healthTrend, type HealthPoint } from "~/lib/browser/storage/health-history";
  import { factorLabel, factorTarget, gradeLabel, type InsightFilter } from "../lib/insights-panels";

  let { score, history = [], onFilter }: {
    score: HealthScore;
    history?: readonly HealthPoint[];
    onFilter: (filter: InsightFilter) => void;
  } = $props();

  const trend = $derived(healthTrend(history));
  const points = $derived(
    history.map((point, index) => {
      const x = history.length === 1 ? 100 : 3 + (194 * index) / (history.length - 1);
      return [x, 3 + 34 * (1 - Math.min(100, Math.max(0, point.score)) / 100)] as const;
    }),
  );
  const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

  const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
</script>

<h2 class="section-heading" id="insights-health-title">Data health</h2>
{#if score.score !== null && score.grade !== null}
  <div class="score">
    <strong class="value">{score.score}<span>/100</span></strong>
    <span class="grade" data-grade={score.grade}>{gradeLabel(score.grade)}</span>
  </div>
  <div
    class="meter"
    role="meter"
    aria-label="Data health score"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={score.score}
    aria-valuetext={`${score.score} out of 100, ${gradeLabel(score.grade)}`}
  >
    <span style:inline-size={`${score.score}%`}></span>
  </div>
  <p class="note">{plural(score.spools, "spool")} checked. Nothing is changed.</p>
  <div class="trend">
    <h3 class="sub">Score over time</h3>
    {#if trend}
      {@const end = points.at(-1)}
      <svg viewBox="0 0 200 40" role="img" aria-label={`Health score went from ${trend.first.score} to ${trend.last.score} over ${trend.count} loads`}>
        <polyline points={points.map(([x, y]) => `${x},${y}`).join(" ")} />
        {#if end}<circle cx={end[0]} cy={end[1]} r="3" />{/if}
      </svg>
      <p class="note">
        {trend.delta === 0 ? "No change" : `${trend.delta > 0 ? "Up" : "Down"} ${Math.abs(trend.delta)} ${Math.abs(trend.delta) === 1 ? "point" : "points"}`}
        since {dateText(trend.first.at)}.
      </p>
    {:else if history[0]}
      <p class="note">First score recorded {dateText(history[0].at)}. Load again later to see a trend.</p>
    {/if}
  </div>
  {#if score.factors.length}
    <h3 class="sub">To do, biggest improvement first</h3>
    <ul class="factors">
      {#each score.factors as factor (factor.id)}
        {@const target = factorTarget(factor.id)}
        <li>
          <span class="label">{factorLabel(factor.id)}</span>
          <span class="detail">{plural(factor.count, "spool")} · worth up to {plural(factor.points, "point")}</span>
          {#if "href" in target}
            <a href={target.href} aria-label={`Show spools with: ${factorLabel(factor.id)}`}>Show</a>
          {:else}
            <ButtonRoot aria-label={`Show spools with: ${factorLabel(factor.id)}`} onclick={() => onFilter(target.filter)}>Show</ButtonRoot>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="good">Nothing to fix. Every spool has the data these checks look for.</p>
  {/if}
{/if}

<style>
  .score { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; margin-block-start: 12px; }
  .value { font-size: 34px; font-weight: 780; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
  .value span { color: var(--muted); font-size: 15px; font-weight: 600; letter-spacing: 0; }
  .grade { border-radius: 999px; background: var(--secondary); padding: 2px 10px; font-size: 12px; font-weight: 700; }
  .grade[data-grade="excellent"], .grade[data-grade="good"] { background: color-mix(in oklab, var(--green) 14%, var(--paper)); color: color-mix(in oklab, var(--green) 80%, var(--ink)); }
  .grade[data-grade="poor"] { background: color-mix(in oklab, var(--danger) 14%, var(--paper)); color: color-mix(in oklab, var(--danger) 80%, var(--ink)); }
  .meter { overflow: hidden; block-size: 8px; margin-block-start: 8px; border-radius: 999px; background: var(--secondary); }
  .meter span { display: block; block-size: 100%; border-radius: inherit; background: var(--primary); }
  .note { margin: 8px 0 0; color: var(--muted); font-size: 13px; }
  .trend svg { display: block; inline-size: min(100%, 320px); block-size: auto; margin-block-start: 6px; }
  .trend polyline { fill: none; stroke: var(--primary); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
  .trend circle { fill: var(--primary); }
  @media (forced-colors: active) { .trend polyline { stroke: CanvasText; } .trend circle { fill: CanvasText; } }
  .good { margin: 12px 0 0; color: var(--muted); font-size: 13px; }
  .sub { margin: 16px 0 4px; font-size: 13px; font-weight: 700; }
  .factors { display: grid; margin: 0; padding: 0; list-style: none; }
  .factors li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 12px; border-block-start: 1px solid var(--line); padding-block: 8px; font-size: 13px; }
  .label { font-weight: 600; }
  .detail { grid-column: 1; color: var(--muted); font-size: 12px; }
  .factors a, .factors :global(button) { grid-column: 2; grid-row: 1 / span 2; border: 0; background: none; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 12px; font-weight: 650; padding: 6px 0; text-decoration: underline; text-underline-offset: 3px; }
  .factors a:focus-visible, .factors :global(button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (forced-colors: active) {
    .meter { border: 1px solid CanvasText; }
    .meter span { forced-color-adjust: none; background: Highlight; }
  }
</style>
