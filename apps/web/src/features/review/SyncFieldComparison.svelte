<script lang="ts">
  import { fieldLabel, tr } from "../../i18n";
  import { formatValue, type FieldValue, type GroupResolution } from "@spoolsync/core/core/compare";
  import type { SpoolGroup } from "@spoolsync/core/core/match";
  import { SOURCE_IDS, SOURCE_LABELS, type ComparableField } from "@spoolsync/core/core/model";
  import { reviewFields } from "@spoolsync/core/workflow";

  let { group, resolution, onResolve }: {
    group: SpoolGroup;
    resolution: GroupResolution;
    onResolve: (field: ComparableField, index: number) => void;
  } = $props();
  const sources = $derived(SOURCE_IDS.filter((source) => group.members[source]));
  const fields = $derived(reviewFields(group, resolution));

  function printable(field: ComparableField, value: FieldValue | undefined): string {
    if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
    if (value === null || value === undefined || value === "") return "—";
    return formatValue(field, value);
  }
</script>

{#if sources.length > 1}
  <div class="comparison" role="region" aria-label={tr("app.cmp.label")}>
    <div class="comparison-grid" role="table" style:--sources={sources.length}>
      <div class="column-headings" role="row"><span role="columnheader">{tr("app.cmp.field")}</span>
        {#each sources as source (source)}<span role="columnheader">{SOURCE_LABELS[source]}</span>{/each}
      </div>
      {#each fields as item (item.field)}
        <div class="field-group" role="rowgroup">
          <div role="row" class:diff={item.kind === "conflict"}>
            <span role="rowheader">{tr(item.kind === "conflict" ? "app.cmp.choose" : "app.cmp.fill", { field: fieldLabel(item.field) })}</span>
            {#each sources as source (source)}
              <span role="cell" class:chosen={item.kind === "conflict" && item.selected >= 0 && item.options[item.selected]?.sources.includes(source)}><span class="source-name" aria-hidden="true">{SOURCE_LABELS[source]}</span><span>{printable(item.field, group.members[source]?.[item.field])}</span></span>
            {/each}
          </div>
          {#if item.kind === "conflict"}
            <div role="row" class="resolution-row">
              <span role="rowheader"><label for={`resolve-${item.field}`}>{tr("app.cmp.useForAll")}</label></span>
              <span role="cell" aria-colspan={sources.length}>
                <select id={`resolve-${item.field}`} value={String(item.selected)}
                  onchange={(event) => onResolve(item.field, Number(event.currentTarget.value))}>
                  <option value="-1">{tr("app.cmp.leave")}</option>
                  {#each item.options as option, index}
                    <option value={String(index)}>{printable(item.field, option.value)} — {option.sources.map((source) => SOURCE_LABELS[source]).join(", ")}</option>
                  {/each}
                </select>
              </span>
            </div>
          {/if}
        </div>
      {:else}
        <div class="field-group" role="rowgroup"><div role="row" class="empty-row"><span role="cell" aria-colspan={sources.length + 1}>{tr("app.cmp.agree")}</span></div></div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .comparison { min-inline-size: 0; overflow-wrap: anywhere; }
  .comparison-grid { margin-block-start: 12px; font-size: 13px; }
  [role="row"] { display: grid; grid-template-columns: minmax(7rem, 0.85fr) repeat(var(--sources), minmax(0, 1fr)); }
  [role="columnheader"], [role="rowheader"], [role="cell"] { border-block-end: 1px solid var(--line); min-inline-size: 0; padding: 10px 12px; }
  [role="columnheader"], [role="rowheader"] { background: var(--secondary); font-weight: 700; }
  .diff { background: var(--orange-soft); }
  .diff [role="rowheader"] { box-shadow: inset 3px 0 0 var(--orange); }
  [role="cell"].chosen { background: color-mix(in oklab, var(--green) 14%, transparent); box-shadow: inset 0 -2px 0 var(--green); font-weight: 650; }
  [role="cell"].chosen > span:last-child::after { content: " ✓" / ""; color: var(--green); }
  .source-name { display: none; }
  .resolution-row [role="cell"] { grid-column: 2 / -1; }
  .empty-row [role="cell"] { grid-column: 1 / -1; }
  select { inline-size: 100%; min-block-size: 44px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-block: 0.45rem; padding-inline-start: 10px; }
  @media (max-width: 760px) {
    .comparison-grid { display: grid; gap: 12px; font-size: 14px; }
    .column-headings { position: absolute; clip-path: inset(50%); inline-size: 1px; block-size: 1px; overflow: hidden; }
    .field-group { min-inline-size: 0; border: 1px solid var(--line); border-radius: 10px; overflow: clip; }
    [role="row"] { grid-template-columns: minmax(0, 1fr); }
    [role="cell"] { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); align-items: baseline; gap: 8px; }
    .source-name { display: block; font-weight: 650; }
    .resolution-row [role="cell"], .empty-row [role="cell"] { display: block; grid-column: 1; border: 0; }
    .resolution-row [role="rowheader"] { background: var(--paper); }
  }
</style>
