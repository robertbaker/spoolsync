<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool, type LoadResult } from "@spoolsync/core/core/model";
  import { matchesSpoolSearch, spoolKey } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { weighInTarget } from "@spoolsync/core/workflow";
  import { formatWeight } from "@spoolsync/web-shared/features/units/units";
  import { tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import { tryLoadSampleInventories } from "../sources/sample-loader";
  import DryingPanel from "./DryingPanel.svelte";
  import LabelPanel from "./LabelPanel.svelte";
  import { spoolLabel } from "./scan-messages";
  import ScanPanel from "./ScanPanel.svelte";
  import WeighInPanel from "./WeighInPanel.svelte";

  let {
    inventories,
    session,
    initialSpool = null,
  }: {
    inventories: readonly LoadResult[];
    session: SyncSession | null;
    initialSpool?: string | null;
  } = $props();

  const RESULT_LIMIT = 8;
  let chosenKey = $state<string | null>(null);
  let search = $state("");
  let sampleStatus = $state("");
  let chosenHeading = $state<HTMLElement>();

  let lastInitialSpool: string | null = null;
  $effect(() => {
    if (initialSpool) {
      chosenKey = initialSpool;
    } else if (lastInitialSpool !== null) {
      chosenKey = null;
    }
    lastInitialSpool = initialSpool;
  });

  const spools = $derived(inventories.flatMap((inventory) => inventory.spools));
  const chosen = $derived(
    chosenKey ? (spools.find((spool) => spoolKey(spool) === chosenKey) ?? null) : null,
  );
  const target = $derived(session && chosenKey ? weighInTarget(session, chosenKey) : null);
  const results = $derived.by(() => {
    const query = search.trim().toLocaleLowerCase();
    return query ? spools.filter((spool) => matchesSpoolSearch(spool, query)) : [];
  });

  const sections = $derived([
    { id: "chosen-title", label: tr("app.ws.chosen") },
    ...(session && target ? [{ id: "weigh-in-title", label: tr("app.weigh.title") }] : []),
    { id: "labels-title", label: tr("app.labels.title") },
    { id: "drying-title", label: tr("app.dry.title") },
  ]);

  function jumpTo(id: string): void {
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }

  async function choose(spool: CommonSpool): Promise<void> {
    chosenKey = spoolKey(spool);
    search = "";
    await tick();
    chosenHeading?.focus();
    chosenHeading?.scrollIntoView({ block: "start" });
  }
</script>

<header class="workshop-heading">
  <h1 class="page-heading" id="workshop-title">{tr("app.nav.workshop")}</h1>
  <p class="page-description">{tr("app.ws.intro")}</p>
</header>

{#if !spools.length}
  <div class="empty-state">
    <strong>{tr("app.ws.emptyTitle")}</strong>
    <p>{tr("app.ws.emptyHint")}</p>
    <div class="button-row">
      <a class="button" href="#/load">{tr("app.ws.addSources")}</a>
      <ButtonRoot
        class="button secondary"
        onclick={async () => {
          sampleStatus = await tryLoadSampleInventories();
        }}
      >
        {tr("app.load.start.trySamples")}
      </ButtonRoot>
    </div>
    {#if sampleStatus}<p role="status">{sampleStatus}</p>{/if}
  </div>
{:else}
  <nav class="jump" aria-label={tr("app.ws.jump")}>
    {#each sections as section (section.id)}
      <button type="button" onclick={() => jumpTo(section.id)}>{section.label}</button>
    {/each}
  </nav>

  <div class="workshop-grid">
    <ScanPanel {spools} onFind={choose} />

    <section class="workshop-card" aria-labelledby="chosen-title">
      <h2 class="section-heading" id="chosen-title" tabindex="-1" bind:this={chosenHeading}>
        {tr("app.ws.chosen")}
      </h2>
      <div class="picker">
        <label for="workshop-spool-search">{tr("app.ws.search")}</label>
        <input
          id="workshop-spool-search"
          type="search"
          enterkeyhint="search"
          placeholder={tr("app.ws.searchPlaceholder")}
          autocomplete="off"
          bind:value={search}
          onkeydown={(event) => {
            if (event.key === "Escape" && search) {
              event.preventDefault();
              search = "";
            }
          }}
        />
      </div>
      {#if search.trim()}
        {#if results.length}
          <ul class="results" aria-label={tr("app.ws.matching")}>
            {#each results.slice(0, RESULT_LIMIT) as spool (spoolKey(spool))}
              <li>
                <ButtonRoot class="result" onclick={() => choose(spool)}>
                  <span>{spoolLabel(spool)}</span>
                  <small>
                    {SOURCE_LABELS[spool.source]} · {spool.sourceId} ·
                    {formatWeight(spool.remainingWeight)}
                  </small>
                </ButtonRoot>
              </li>
            {/each}
          </ul>
          {#if results.length > RESULT_LIMIT}
            <p class="hint">{tr("app.ws.moreMatch", { count: results.length - RESULT_LIMIT })}</p>
          {/if}
        {:else}
          <p class="hint">{tr("app.ws.noMatch")}</p>
        {/if}
      {/if}

      {#if chosen}
        <div class="chosen" data-spool={chosenKey}>
          <div>
            <p class="chosen-name">{spoolLabel(chosen)}</p>
            <p class="hint">
              {SOURCE_LABELS[chosen.source]} · {spoolKey(chosen)} ·
              {tr("app.ws.left", { weight: formatWeight(chosen.remainingWeight) })}
            </p>
          </div>
          <div class="button-row">
            <a
              class="button outline"
              href={`#/review?spool=${encodeURIComponent(spoolKey(chosen))}`}
            >
              {tr("app.ws.openSync")}
            </a>
            <a
              class="button outline"
              href={`#/share?spool=${encodeURIComponent(spoolKey(chosen))}`}
            >
              {tr("app.ws.shareCard")}
            </a>
            <ButtonRoot class="button secondary" onclick={() => (chosenKey = null)}>
              {tr("app.ws.clear")}
            </ButtonRoot>
          </div>
        </div>
      {:else if !search.trim()}
        <p class="hint">{tr("app.ws.chooseHint")}</p>
      {/if}
    </section>

    {#if session && target}
      {#key target.key}
        <WeighInPanel {session} {target} />
      {/key}
    {/if}

    <LabelPanel {inventories} {chosen} />
    <DryingPanel {inventories} onChoose={choose} />
  </div>
{/if}

<style>
  .workshop-heading {
    margin-block-end: 20px;
  }

  .workshop-grid {
    display: grid;
    gap: 18px;
  }

  .workshop-grid :global(.section-heading) {
    scroll-margin-block-start: 90px;
  }

  .jump {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-block-end: 16px;
  }

  .jump button {
    min-block-size: 34px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    padding: 0 14px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    font-weight: 620;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  .jump button:hover {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }
  @media (prefers-reduced-motion: no-preference) {
    .jump button:active {
      scale: 0.97;
    }
  }

  .jump button:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  @media print {
    .jump {
      display: none;
    }
  }

  #chosen-title:focus,
  .workshop-grid :global(.section-heading:focus) {
    outline: none;
  }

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
    box-shadow: var(--shadow-sm);
  }

  .picker {
    display: grid;
    gap: 6px;
    margin-block-start: 12px;
  }

  .picker label {
    font-size: 13.5px;
    font-weight: 650;
  }

  .picker input {
    min-block-size: 40px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    padding: 0 12px;
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  .picker input:hover:not(:focus) {
    border-color: var(--line-strong);
  }

  .picker input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }

  .results {
    display: grid;
    gap: 6px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }

  .results :global(.result) {
    display: grid;
    inline-size: 100%;
    gap: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    padding: 10px 13px;
    color: var(--ink);
    cursor: pointer;
    font-size: 13.5px;
    font-weight: 650;
    line-height: 1.35;
    text-align: start;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  .results :global(.result:hover),
  .results :global(.result:focus-visible) {
    border-color: var(--primary);
    background: var(--accent-soft);
    box-shadow: var(--shadow-sm);
  }

  .results :global(.result span) {
    overflow-wrap: anywhere;
  }

  .results :global(.result small),
  .hint {
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 400;
    line-height: 1.35;
  }

  .hint {
    margin: 10px 0 0;
    line-height: 1.5;
  }

  .chosen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-block-start: 14px;
    border: 1px solid color-mix(in oklab, var(--primary) 32%, var(--line));
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--accent-soft);
    box-shadow: var(--shadow-xs);
    padding: 13px 15px;
  }

  .chosen > div:first-child {
    min-inline-size: 0;
  }

  .chosen-name {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  @media (max-width: 40rem) {
    .workshop-card {
      padding: 16px;
    }

    .chosen .button-row {
      inline-size: 100%;
    }

    .chosen .button-row > :global(*) {
      flex: 1 1 auto;
      justify-content: center;
    }
  }

  .chosen .hint {
    margin-block-start: 2px;
  }

  @media (min-width: 1100px) {
    .workshop-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
    }
  }
</style>
