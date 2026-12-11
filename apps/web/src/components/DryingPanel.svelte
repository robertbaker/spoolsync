<script lang="ts">
  import { groupDrying, spoolsToDry, type DryingAdvice } from "@spoolsync/core/core/drying";
  import type { CommonSpool, LoadResult } from "@spoolsync/core/core/model";
  import { spoolKey } from "@spoolsync/core/workflow";
  import { formatWeight } from "~/lib/units";
  import { driedText, forgetDried, isoDay, markDried, readDryingLog } from "../lib/workshop-drying";
  import { spoolLabel } from "../lib/workshop-scan";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { inventories, onChoose }: {
    inventories: readonly LoadResult[];
    onChoose: (spool: CommonSpool) => void;
  } = $props();

  const LIMIT = 30;
  let includeLow = $state(false);
  let log = $state.raw(readDryingLog());
  let status = $state("");
  const now = new Date();

  const entries = $derived(
    spoolsToDry(inventories.flatMap((inventory) => inventory.spools), { includeLow }),
  );
  const groups = $derived(groupDrying(entries));

  const hours = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} h`;
  const settings = (advice: DryingAdvice) =>
    `${advice.tempC} °C for ${hours(advice.hours)}${advice.origin === "catalog" ? " (from the catalog)" : " (typical)"}`;

  function dried(spool: CommonSpool): void {
    const next = markDried(spoolKey(spool), isoDay(new Date()));
    if (!next) {
      status = "Could not save the drying date in this browser.";
      return;
    }
    log = next;
    status = `Recorded ${spoolLabel(spool)} as dried today.`;
  }

  function forget(spool: CommonSpool): void {
    const next = forgetDried(spoolKey(spool));
    if (!next) {
      status = "Could not update the drying dates in this browser.";
      return;
    }
    log = next;
    status = `Forgot the drying date for ${spoolLabel(spool)}.`;
  }
</script>

<section class="workshop-card" aria-labelledby="drying-title">
  <h2 class="section-heading" id="drying-title">Drying guide</h2>
  <p class="intro">
    Spools of materials that absorb moisture, grouped so several can go in the dryer together, with the
    usual settings. Check the manufacturer's advice for the exact filament. Drying dates are remembered
    in this browser only.
  </p>
  <label class="toggle">
    <input type="checkbox" bind:checked={includeLow} />
    Also show materials that rarely need drying (PLA, ABS, ASA)
  </label>
  <p class="status" role="status" aria-live="polite">{status}</p>

  {#if groups.length}
    <div class="groups">
      {#each groups as group (group.key)}
        <section class="group" aria-label={group.material}>
          <h3>{group.material}: {settings(group.advice)}</h3>
          <ul>
            {#each group.entries.slice(0, LIMIT) as { spool, advice } (spoolKey(spool))}
              {@const key = spoolKey(spool)}
              {@const day = log.get(key)}
              <li data-spool={key}>
                <div class="spool">
                  <ButtonRoot class="link" onclick={() => onChoose(spool)}>{spoolLabel(spool)}</ButtonRoot>
                  <span class="meta">
                    {spool.remainingWeight === null ? "" : `${formatWeight(spool.remainingWeight)} left · `}{driedText(day, now)}{#if advice.origin === "catalog" && advice !== group.advice}
                      · {settings(advice)}{/if}
                  </span>
                </div>
                <div class="row-actions">
                  <ButtonRoot class="button secondary" onclick={() => dried(spool)} aria-label={`Mark ${spoolLabel(spool)} as dried today`}>Dried today</ButtonRoot>
                  {#if day}
                    <ButtonRoot class="button secondary" onclick={() => forget(spool)} aria-label={`Forget drying date for ${spoolLabel(spool)}`}>Forget</ButtonRoot>
                  {/if}
                </div>
              </li>
            {/each}
            {#if group.entries.length > LIMIT}
              <li class="meta">and {group.entries.length - LIMIT} more</li>
            {/if}
          </ul>
        </section>
      {/each}
    </div>
  {:else}
    <div class="empty-state">
      <strong>Nothing to dry</strong>
      <p>No loaded spool is made of a material that usually needs drying.</p>
    </div>
  {/if}
</section>

<style>
  .workshop-card {
    border: 1px solid var(--line);
    border-radius: 14px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 20px;
  }

  .intro,
  .status {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.5;
  }

  .status {
    min-block-size: 1.5em;
    color: var(--ink);
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-block-start: 12px;
    font-size: 13.5px;
  }

  .toggle input {
    accent-color: var(--primary);
  }

  .groups {
    display: grid;
    gap: 12px;
    margin-block-start: 8px;
  }

  .group {
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px 14px;
  }

  h3 {
    margin: 0;
    font-size: 14px;
  }

  ul {
    display: grid;
    gap: 8px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    border-block-start: 1px solid var(--line);
    padding-block-start: 8px;
  }

  .spool {
    display: grid;
    min-inline-size: 0;
    gap: 2px;
  }

  :global(.link) {
    border: 0;
    background: none;
    padding: 0;
    color: var(--accent-text);
    cursor: pointer;
    font-size: 13.5px;
    font-weight: 650;
    text-align: start;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .meta {
    color: var(--muted);
    font-size: 12.5px;
  }

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .row-actions :global(.button) {
    min-block-size: 34px;
    padding-inline: 12px;
    font-size: 12.5px;
  }

  .empty-state {
    margin-block-start: 12px;
  }
</style>
