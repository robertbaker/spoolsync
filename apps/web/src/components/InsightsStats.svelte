<script lang="ts">
  import { SOURCE_IDS, SOURCE_LABELS, type LoadResult } from "@spoolsync/core/core/model";
  import { summarizeInventory } from "@spoolsync/core/workflow";
  import { loadLowStockPolicy } from "~/lib/low-stock";

  import type { ChartFormat } from "../lib/insights-charts";

  let { inventories, format }: { inventories: readonly LoadResult[]; format: ChartFormat } = $props();

  const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
  const summaries = $derived.by(() => {
    const policy = loadLowStockPolicy();
    const bySource = new Map(inventories.map((inventory) => [inventory.source, inventory] as const));
    return SOURCE_IDS.flatMap((source) => {
      const inventory = bySource.get(source);
      return inventory ? [summarizeInventory(inventory, policy)] : [];
    });
  });
</script>

<ul class="stats" aria-label="Loaded services">
  {#each summaries as summary (summary.source)}
    <li>
      <p class="service">{SOURCE_LABELS[summary.source]}</p>
      <p class="count">{summary.spools.toLocaleString()} <span>{summary.spools === 1 ? "spool" : "spools"}</span></p>
      <p class="detail">
        {[plural(summary.brands, "brand"), plural(summary.materials, "material"), summary.archived ? `${summary.archived.toLocaleString()} archived` : null].filter(Boolean).join(" · ")}
      </p>
      <p class="detail">
        {format.weight(summary.remainingGrams)} remaining{summary.unknownWeights ? ` (${summary.unknownWeights.toLocaleString()} without a weight)` : ""}
      </p>
      {#if summary.runningLow}
        <p class="low">{summary.runningLow.toLocaleString()} running low</p>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 12px; margin: 0; padding: 0; list-style: none; }
  li { border: 1px solid var(--line); border-radius: 14px; corner-shape: squircle; background: var(--paper); padding: 15px 17px; }
  p { margin: 0; }
  .service { color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
  .count { margin-block-start: 4px; font-size: 25px; font-weight: 760; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
  .count span { color: var(--muted); font-size: 13px; font-weight: 500; letter-spacing: 0; }
  .detail { margin-block-start: 2px; color: var(--muted); font-size: 12px; }
  .low { margin-block-start: 6px; color: color-mix(in oklab, var(--warning) 72%, var(--ink)); font-size: 12px; font-weight: 650; }
</style>
