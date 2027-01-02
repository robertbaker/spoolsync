<script lang="ts">
  import { groupDrying, spoolsToDry, type DryingAdvice } from "@spoolsync/core/core/drying";
  import { SOURCE_LABELS, type CommonSpool, type LoadResult } from "@spoolsync/core/core/model";
  import { spoolKey } from "@spoolsync/core/workflow";
  import { formatWeight } from "@spoolsync/web-shared/features/units/units";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr, trNumber } from "../../i18n";
  import {
    driedText,
    dryingSpoolKey,
    forgetDried,
    isoDay,
    markDried,
    readDryingLog,
  } from "./drying-log";
  import { spoolLabel } from "./scan-messages";

  let {
    inventories,
    onChoose,
  }: {
    inventories: readonly LoadResult[];
    onChoose: (spool: CommonSpool) => void;
  } = $props();

  const LIMIT = 30;
  let includeLow = $state(false);
  let log = $state.raw(readDryingLog());
  let expandedGroups = $state.raw(new Set<string>());
  let status = $state("");
  const now = new Date();

  const entries = $derived(
    spoolsToDry(
      inventories.flatMap((inventory) => inventory.spools),
      { includeLow },
    ),
  );
  const groups = $derived(groupDrying(entries));
  const inventoryBySource = $derived(new Map(inventories.map((item) => [item.source, item])));
  const dryingKey = (spool: CommonSpool) =>
    dryingSpoolKey(spool, inventoryBySource.get(spool.source));

  const settings = (advice: DryingAdvice) =>
    `${tr("app.dry.settings", { temp: trNumber(advice.tempC), hours: trNumber(advice.hours, { maximumFractionDigits: 1 }) })} ${tr(advice.origin === "catalog" ? "app.dry.catalog" : "app.dry.typical")}`;

  function dried(spool: CommonSpool): void {
    const next = markDried(dryingKey(spool), isoDay(new Date()));
    if (!next) {
      status = tr("app.dry.saveFailed");
      return;
    }
    log = next;
    status = tr("app.dry.recorded", { spool: spoolLabel(spool) });
  }

  function forget(spool: CommonSpool): void {
    const next = forgetDried(dryingKey(spool));
    if (!next) {
      status = tr("app.dry.updateFailed");
      return;
    }
    log = next;
    status = tr("app.dry.forgot", { spool: spoolLabel(spool) });
  }
</script>

<section class="workshop-card" aria-labelledby="drying-title">
  <h2 class="section-heading" id="drying-title">{tr("app.dry.title")}</h2>
  <p class="intro">
    {tr("app.dry.intro")}
  </p>
  <label class="toggle">
    <input type="checkbox" bind:checked={includeLow} />
    {tr("app.dry.includeLow")}
  </label>
  <p class="status" role="status" aria-live="polite">{status}</p>

  {#if groups.length}
    <div class="groups">
      {#each groups as group (group.key)}
        {@const expanded = expandedGroups.has(group.key)}
        <section class="group" aria-label={group.material}>
          <h3>{group.material}: {settings(group.advice)}</h3>
          <ul>
            {#each
              expanded ? group.entries : group.entries.slice(0, LIMIT) as {
                spool,
                advice,
              } (spoolKey(spool))
            }
              {@const key = spoolKey(spool)}
              {@const day = log.get(dryingKey(spool))}
              <li data-spool={key}>
                <div class="spool">
                  <ButtonRoot class="link" onclick={() => onChoose(spool)}>
                    {spoolLabel(spool)}
                  </ButtonRoot>
                  <span class="meta">
                    {SOURCE_LABELS[spool.source]} ·
                    {spool.remainingWeight === null
                      ? ""
                      : `${tr("app.ws.left", { weight: formatWeight(spool.remainingWeight) })} · `}{driedText(
                      day,
                      now,
                    )}{#if advice.origin === "catalog" && advice !== group.advice}
                      · {settings(advice)}
                    {/if}
                  </span>
                </div>
                <div class="row-actions">
                  <ButtonRoot
                    class="button secondary"
                    onclick={() => dried(spool)}
                    aria-label={tr("app.dry.markLabel", { spool: spoolLabel(spool) })}
                  >
                    {tr("app.dry.driedToday")}
                  </ButtonRoot>
                  {#if day}
                    <ButtonRoot
                      class="button secondary"
                      onclick={() => forget(spool)}
                      aria-label={tr("app.dry.forgetLabel", { spool: spoolLabel(spool) })}
                    >
                      {tr("app.dry.forget")}
                    </ButtonRoot>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
          {#if group.entries.length > LIMIT}
            <ButtonRoot
              class="button secondary group-toggle"
              aria-expanded={expanded}
              onclick={() =>
                (expandedGroups = expandedGroups.symmetricDifference(new Set([group.key])))
              }
            >
              {expanded
                ? tr("app.tools.showFewer")
                : tr("app.pager.all", { total: group.entries.length })}
            </ButtonRoot>
          {/if}
        </section>
      {/each}
    </div>
  {:else}
    <div class="empty-state">
      <strong>{tr("app.dry.emptyTitle")}</strong>
      <p>{tr("app.dry.emptyHint")}</p>
    </div>
  {/if}
</section>

<style>
  .workshop-card {
    min-inline-size: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 22px;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms var(--ease-out),
      box-shadow 150ms var(--ease-out);
  }

  .workshop-card:hover {
    border-color: var(--line-strong);
  }

  .intro,
  .status {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.55;
  }

  .status {
    min-block-size: 1.4em;
    color: var(--ink);
    font-size: 13px;
  }

  .status:empty {
    min-block-size: 0;
    margin: 0;
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-block-start: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    padding: 7px 12px;
    color: var(--ink);
    font-size: 13px;
    font-weight: 560;
    cursor: pointer;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out);
  }

  .toggle:hover {
    border-color: var(--line-strong);
  }

  .toggle input {
    accent-color: var(--primary);
  }

  .groups {
    display: grid;
    gap: 14px;
    margin-block-start: 14px;
  }

  .group {
    overflow: clip;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    padding: 0;
    box-shadow: var(--shadow-xs);
  }

  .group :global(.group-toggle) {
    margin: 10px 14px 12px;
  }

  h3 {
    margin: 0;
    border-block-end: 1px solid var(--line);
    background: var(--surface-subtle);
    padding: 10px 14px;
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }

  ul {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    border-block-start: 1px solid var(--line);
    padding: 10px 14px;
    transition: background-color 120ms var(--ease-out);
  }

  li:first-child {
    border-block-start: 0;
  }

  li:hover {
    background: color-mix(in oklab, var(--secondary) 45%, transparent);
  }

  .spool {
    display: grid;
    flex: 1 1 14rem;
    min-inline-size: 0;
    gap: 3px;
  }

  :global(.link) {
    border: 0;
    background: none;
    padding: 0;
    color: var(--accent-text);
    cursor: pointer;
    font-size: 13.5px;
    font-weight: 660;
    text-align: start;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  :global(.link:hover) {
    text-decoration-thickness: 2px;
  }

  :global(.link:focus-visible) {
    outline: none;
    border-radius: 4px;
    box-shadow: 0 0 0 3px var(--ring);
  }

  .meta {
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    line-height: 1.45;
  }

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  @media (max-width: 30rem) {
    .row-actions {
      flex: 1 1 100%;
    }

    .row-actions :global(.button) {
      flex: 1 1 auto;
    }
  }

  .row-actions :global(.button) {
    min-block-size: 34px;
    border-radius: var(--radius-sm);
    padding-inline: 12px;
    font-size: 12.5px;
  }

  .empty-state {
    margin-block-start: 14px;
    border-radius: var(--radius-md);
    padding: 20px;
  }

  @media (pointer: coarse) {
    .toggle,
    .row-actions :global(.button),
    :global(.link) {
      min-block-size: 44px;
    }
  }
</style>
