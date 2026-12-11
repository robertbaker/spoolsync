<script lang="ts">
  import { pairKey } from "@spoolsync/core/core/match";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { SOURCE_LABELS, allSpools, type LoadResult } from "@spoolsync/core/core/model";
  import {
    detailRows,
    findDuplicateSpools,
    findSpoolDetail,
    linkedIds,
    recordTitle,
    spoolHistory,
    spoolKey,
    type Candidate,
    type DetailRow,
  } from "@spoolsync/core/workflow";
  import { loadMatchDecisions } from "~/lib/browser/storage";
  import { readStockHistory } from "~/lib/browser/storage/stock-history";
  import { formatMoney, formatWeight, type WeightUnit } from "~/lib/units";

  let { inventories, openKey, unit, onClose }: {
    inventories: readonly LoadResult[];
    /** The spool to show; `null` keeps the drawer closed. */
    openKey: string | null;
    unit: WeightUnit;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let title = $state<HTMLElement>();

  const REASON_TEXT: Record<Candidate["reason"], string> = {
    suggestion: "Looks like the same spool",
    duplicate: "Possible duplicate in the same service",
    confirmed: "Linked by your answer",
  };

  const detail = $derived.by(() => {
    if (!openKey) return null;
    const decisions = loadMatchDecisions();
    const rejected = new Set(decisions.rejected);
    const duplicates = findDuplicateSpools(inventories, {
      isDifferent: (a, b) => rejected.has(pairKey(spoolKey(a), spoolKey(b))),
    });
    return findSpoolDetail(allSpools(inventories), openKey, decisions, duplicates);
  });
  const rows = $derived(detail ? detailRows(detail.columns) : []);
  const stockHistory = $derived.by(() => {
    void openKey;
    return readStockHistory();
  });
  const heading = $derived(
    detail
      ? [detail.spool.vendor, detail.spool.material, detail.spool.name].filter(Boolean).join(" ") || detail.spool.sourceId
      : "",
  );

  $effect(() => {
    if (!dialog) return;
    if (detail && !dialog.open) {
      dialog.showModal();
      title?.focus();
    } else if (!detail && dialog.open) {
      // Closed by the screen, or the spool was unloaded while the drawer was open.
      dialog.close();
    }
  });

  function isEmpty(value: DetailRow["values"][number]): boolean {
    return value === null || value === "" || (Array.isArray(value) && value.length === 0);
  }

  function cellText(row: DetailRow, value: DetailRow["values"][number]): string {
    if (isEmpty(value)) return "—";
    switch (row.kind) {
      case "weight":
        return formatWeight(typeof value === "number" ? value : null, unit);
      case "money":
        return typeof value === "number" ? formatMoney(value) : String(value);
      case "flag":
        return value === true ? "Yes" : "No";
      default:
        return String(value);
    }
  }

  function formatDate(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString();
  }

  function closeOnBackdrop(event: MouseEvent): void {
    if (event.target === dialog) dialog?.close();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class="spool-drawer"
  aria-labelledby="spool-drawer-title"
  onclose={onClose}
  onclick={closeOnBackdrop}
>
  {#if detail}
    <div class="drawer-body">
      <header class="drawer-header">
        <div>
          <h2 id="spool-drawer-title" tabindex="-1" bind:this={title}>{heading}</h2>
          <p>
            {detail.columns.length > 1
              ? `Listed in ${detail.columns.length} services: ${detail.columns.map((column) => SOURCE_LABELS[column.source]).join(", ")}.`
              : `Listed in ${SOURCE_LABELS[detail.spool.source]} only.`}
            {detail.spool.archived ? " Archived." : ""}
          </p>
        </div>
        <ButtonRoot class="button secondary" aria-label="Close spool details" onclick={() => dialog?.close()}>Close</ButtonRoot>
      </header>

      <div class="button-row">
        <a class="button outline" href={`#/review?spool=${encodeURIComponent(detail.key)}`}>Review in Sync</a>
      </div>

      <section aria-labelledby="drawer-fields-heading">
        <h3 id="drawer-fields-heading">Fields by service</h3>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="field-table" tabindex="0" role="region" aria-label="Fields by service (scrollable)">
          <table>
            <caption class="sr-only">Every field of this spool in each loaded service</caption>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {#each detail.columns as column, index (index)}
                  <th scope="col">{SOURCE_LABELS[column.source]}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each rows as row (row.id)}
                <tr class:differs={row.differs}>
                  <th scope="row">{row.label}{#if row.differs}<span class="differs-note">differs</span>{/if}</th>
                  {#each row.values as value, valueIndex (valueIndex)}
                    <td>
                      {#if row.kind === "colors" && Array.isArray(value) && value.length}
                        <span class="colors">
                          {#each value as color, colorIndex (colorIndex)}
                            <span class="color"><span class="dot" style:background={`#${color}`} aria-hidden="true"></span>#{color}</span>
                          {/each}
                        </span>
                      {:else}
                        {cellText(row, value)}
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="drawer-ids-heading">
        <h3 id="drawer-ids-heading">Linked ids</h3>
        <ul class="cards">
          {#each detail.columns as column, index (index)}
            {@const ids = linkedIds(column)}
            <li>
              <p class="card-title">{recordTitle(column)}</p>
              {#if ids.length}
                <ul class="ids">
                  {#each ids as id, idIndex (idIndex)}
                    <li>{id.label}: <code>{id.value}</code></li>
                  {/each}
                </ul>
              {:else}
                <p class="muted">No ids from other services.</p>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section aria-labelledby="drawer-history-heading">
        <h3 id="drawer-history-heading">History</h3>
        <ul class="cards single">
          {#each detail.columns as column, index (index)}
            {@const trail = spoolHistory(column, new Map(), stockHistory).serviceTrail}
            <li>
              <p class="card-title">{recordTitle(column)}</p>
              {#if trail.length}
                <p class="muted">{SOURCE_LABELS[column.source]} totals at recent loads (SpoolSync keeps totals per service, not per spool):</p>
                <ul class="ids">
                  {#each trail as point, pointIndex (pointIndex)}
                    <li>{formatDate(point.at)}: {formatWeight(point.totalGrams, unit)} across {point.spoolCount} {point.spoolCount === 1 ? "spool" : "spools"}</li>
                  {/each}
                </ul>
              {:else}
                <p class="muted">No loads of this service recorded yet.</p>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section aria-labelledby="drawer-different-heading">
        <h3 id="drawer-different-heading">Same spool or not</h3>
        {#if detail.candidates.length}
          <ul class="cards single">
            {#each detail.candidates as candidate, index (index)}
              <li>
                <p class="card-title">{recordTitle(candidate.spool)}</p>
                <p class="muted">
                  {[
                    REASON_TEXT[candidate.reason],
                    [candidate.spool.vendor, candidate.spool.material, candidate.spool.name].filter(Boolean).join(" "),
                    ...candidate.because,
                  ].filter(Boolean).join(" · ")}
                </p>
              </li>
            {/each}
          </ul>
          <p class="muted">Confirm or reject these matches on the Sync screen.</p>
        {:else}
          <p class="muted">No other records look like this spool.</p>
        {/if}
      </section>
    </div>
  {/if}
</dialog>

<style>
  .spool-drawer { margin:0 0 0 auto; padding:0; inline-size:min(100%, 48rem); max-inline-size:100%; block-size:100dvh; max-block-size:none; overflow-y:auto; overscroll-behavior:contain; border:0; border-inline-start:1px solid var(--line); background:var(--canvas); color:var(--ink); box-shadow:0 0 48px rgb(0 0 0 / .2); }
  .spool-drawer::backdrop { background:rgb(0 0 0 / .28); backdrop-filter:blur(2px); }
  .drawer-body { display:grid; gap:22px; padding:22px; }
  .drawer-header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
  .drawer-header h2 { margin:0; font-size:clamp(19px, 2vw, 23px); font-weight:750; letter-spacing:-.02em; overflow-wrap:anywhere; }
  .drawer-header h2:focus-visible { outline:2px solid var(--primary); outline-offset:3px; border-radius:4px; }
  .drawer-header p { margin:6px 0 0; color:var(--muted); font-size:14px; }
  section { display:grid; gap:10px; }
  h3 { margin:0; color:var(--muted); font-size:12.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
  .field-table { overflow-x:auto; border:1px solid var(--line); border-radius:10px; background:var(--paper); }
  .field-table:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  table { inline-size:100%; border-collapse:collapse; font-size:14px; }
  th, td { padding:8px 12px; border-block-start:1px solid var(--line); text-align:start; vertical-align:top; overflow-wrap:anywhere; }
  thead th { border-block-start:0; background:var(--secondary); color:var(--muted); font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
  tbody th { font-weight:600; white-space:nowrap; }
  tr.differs { background:color-mix(in oklab, var(--warning) 10%, var(--paper)); }
  .differs-note { margin-inline-start:8px; color:var(--warning); font-size:12px; font-weight:600; }
  .colors { display:flex; flex-wrap:wrap; gap:6px; }
  .color { display:inline-flex; align-items:center; gap:4px; font-size:12.5px; }
  .dot { inline-size:14px; block-size:14px; border:1px solid rgb(0 0 0 / .15); border-radius:50%; }
  .cards { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap:8px; margin:0; padding:0; list-style:none; }
  .cards.single { grid-template-columns:1fr; }
  .cards > li { padding:12px; border:1px solid var(--line); border-radius:10px; background:var(--paper); }
  .card-title { margin:0; font-weight:650; }
  .ids { margin:6px 0 0; padding:0; list-style:none; color:var(--muted); font-size:13px; overflow-wrap:anywhere; }
  .muted { margin:4px 0 0; color:var(--muted); font-size:13px; line-height:1.45; }
  code { font-size:12.5px; }
  @media (max-width:540px) { .drawer-body { padding:16px; gap:18px; } }
</style>
