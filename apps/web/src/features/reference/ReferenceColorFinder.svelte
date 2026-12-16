<script lang="ts">
  import type { CommonSpool } from "@spoolsync/core/core/model";
  import { spoolName } from "@spoolsync/core/core/spool-name";
  import { ColorIndex, type ReferenceCatalog, type ReferenceItem } from "@spoolsync/core/core/reference";

  import { tr as t } from "../../i18n";

  import { referenceName, safeLink } from "./reference-presentation";
  import ReferenceSwatch from "./ReferenceSwatch.svelte";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  /**
   * "Find similar colors": the catalog colors nearest to a spool's color or to one typed in, by the
   * difference the eye can tell (CIEDE2000). Re-created for each catalog, so one index is built per
   * catalog and typing only re-searches.
   */
  let { catalog, spools, selectedFor }: {
    catalog: ReferenceCatalog;
    spools: ReadonlyMap<string, CommonSpool>;
    selectedFor: (spoolKey: string) => ReferenceItem["selected"];
  } = $props();

  const HEX = /^#?([0-9a-f]{6})$/i;
  const id = $props.id();
  let opened = $state(false);
  let spoolKey = $state("");
  let hex = $state("");
  let sameMaterial = $state(false);

  // Built on first open: indexing a large catalog is not free.
  const index = $derived(opened ? new ColorIndex(catalog.entries) : null);
  const coloured = $derived(
    [...spools.entries()]
      .filter(([, spool]) => spool.colors.length === 1 && HEX.test(spool.colors[0]!))
      .slice(0, 500),
  );
  const label = (spool: CommonSpool) =>
    spoolName(spool) || `Spool ${spool.sourceId}`;

  const search = $derived.by(() => {
    const typed = hex.trim();
    const match = HEX.exec(typed);
    if (!index || !match) return { invalid: Boolean(typed), found: [], text: typed ? t("reference.colors.invalid") : "" };
    const spool = spools.get(spoolKey);
    const tied = spool ? selectedFor(`${spool.source}:${spool.sourceId}`)?.reference : null;
    const found = index.nearest(match[1]!, {
      limit: 8,
      material: sameMaterial ? (spool?.material ?? null) : null,
      excludeId: tied?.id ?? null,
    });
    return {
      invalid: false,
      found,
      text: found.length
        ? t("reference.colors.found", { count: found.length })
        : sameMaterial && !spool?.material
          ? t("reference.colors.needMaterial")
          : t("reference.colors.none"),
    };
  });

  function chooseSpool(key: string): void {
    spoolKey = key;
    const color = spools.get(key)?.colors[0];
    if (color) hex = `#${color}`;
  }

  const verdictText = (verdict: "match" | "close" | "mismatch") =>
    t(verdict === "match" ? "reference.colors.same" : verdict === "close" ? "reference.colors.close" : "reference.colors.different");
</script>

{#if catalog.entries.length}
  <Collapsible.Root class="finder" bind:open={opened}>
    <Collapsible.Trigger class="finder-trigger">{t("reference.colors.title")}</Collapsible.Trigger>
    <Collapsible.Panel class="finder-body">
      <p class="help">{t("reference.colors.help")}</p>
      <div class="controls">
        <label for={`${id}-spool`}>{t("reference.colors.spool")}
          <select id={`${id}-spool`} value={spoolKey} onchange={(event) => chooseSpool(event.currentTarget.value)}>
            <option value="">{coloured.length ? t("reference.colors.choose") : t("reference.colors.noneColored")}</option>
            {#each coloured as [key, spool] (key)}
              <option value={key}>{label(spool)} (#{spool.colors[0]})</option>
            {/each}
          </select>
        </label>
        <label for={`${id}-hex`}>{t("reference.colors.hex")}
          <!-- Typing a color of one's own leaves the chosen spool behind. -->
          <input id={`${id}-hex`} type="text" maxlength="7" autocomplete="off" spellcheck="false" placeholder="#RRGGBB"
            bind:value={hex} oninput={() => (spoolKey = "")} aria-invalid={search.invalid || undefined} aria-describedby={`${id}-status`} />
        </label>
      </div>
      <label class="check" for={`${id}-material`}><input id={`${id}-material`} type="checkbox" bind:checked={sameMaterial} />{t("reference.colors.sameMaterial")}</label>
      <p class="status" id={`${id}-status`} role="status" aria-live="polite">{search.text}</p>
      {#if search.found.length}
        <ul>
          {#each search.found as { reference, deltaE, verdict } (reference.id)}
            {@const link = safeLink(reference.sourceUrl ?? reference.url)}
            <li data-reference={reference.id}>
              <ReferenceSwatch hex={reference.colorHex ?? "000000"} />
              <span>{referenceName(reference, true)}</span>
              <span class="muted">#{reference.colorHex}, {verdictText(verdict)} (ΔE {deltaE.toFixed(1)})</span>
              {#if link}<a href={link} target="_blank" rel="noopener noreferrer">{t("reference.colors.view")}</a>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  :global(.finder) { border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; font-size: 13px; }
  :global(.finder-trigger) { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; padding: 10px 12px; cursor: pointer; font: inherit; font-weight: 650; text-align: start; }
  :global(.finder-trigger)::after { content: "+"; color: var(--accent-text); font-size: 16px; font-weight: 600; }
  :global(.finder-trigger[aria-expanded="true"])::after { content: "\2212"; }
  :global(.finder-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
  :global(.finder-body) { display: grid; gap: 10px; padding: 0 12px 10px; }
  .help, .status, .muted { color: var(--muted); font-size: 12px; }
  .status { min-block-size: 1.4em; }
  .controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 10px; }
  .controls label { display: grid; gap: 4px; font-size: 12px; font-weight: 650; }
  .controls :is(select, input) { inline-size: 100%; min-height: 36px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); padding-inline: 8px; font-weight: 400; }
  [aria-invalid="true"] { border-color: var(--danger); }
  .check { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  .check input { inline-size: 16px; block-size: 16px; accent-color: var(--accent); }
  ul { display: grid; gap: 6px; padding: 0; list-style: none; font-size: 12.5px; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; overflow-wrap: anywhere; }
  a { color: var(--accent-text); font-weight: 650; text-decoration: underline; text-underline-offset: 2px; }
</style>
