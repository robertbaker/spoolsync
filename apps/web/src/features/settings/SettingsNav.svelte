<script lang="ts">
  import { onMount } from "svelte";
  import { tr } from "../../i18n";
  import { SETTINGS_GROUPS } from "./settings-sections";

  let { query = $bindable(""), matches, count }: {
    query?: string;
    /** Heading ids of the sections the search keeps; `null` when not searching. */
    matches: Set<string> | null;
    count: number;
  } = $props();

  let active = $state<string>(SETTINGS_GROUPS[0]!.sections[0]!.id);

  function jump(id: string): void {
    const heading = document.getElementById(id);
    if (!heading) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.closest("section")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    // Move focus so keyboard and screen-reader users land in the section, without re-scrolling.
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    active = id;
  }

  onMount(() => {
    const headings = SETTINGS_GROUPS.flatMap((group) => group.sections).flatMap((section) => {
      const element = document.getElementById(section.id);
      return element ? [element] : [];
    });
    // A heading counts as current while it sits in the band just below the sticky bar.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) active = entry.target.id;
      },
      { rootMargin: "-110px 0px -65% 0px" },
    );
    for (const heading of headings) observer.observe(heading);
    return () => observer.disconnect();
  });
</script>

<nav class="settings-nav" aria-label={tr("app.set.nav")}>
  <input
    class="nav-search"
    type="search"
    bind:value={query}
    placeholder={tr("app.set.search.placeholder")}
    aria-label={tr("app.set.search")}
    autocomplete="off"
    onkeydown={(event) => { if (event.key === "Escape" && query) { query = ""; event.stopPropagation(); } }}
  />
  <span class="nav-count" role="status" aria-live="polite">{matches ? tr("app.set.search.count", { count }) : ""}</span>
  {#each SETTINGS_GROUPS as group (group.id)}
    {@const visible = group.sections.filter((section) => !matches || matches.has(section.id))}
    {#if visible.length}
    <div class="nav-group" role="group" aria-labelledby="settings-nav-{group.id}">
      <span class="nav-group-label" id="settings-nav-{group.id}">{tr(group.label)}</span>
      <ul>
        {#each visible as section (section.id)}
          <li>
            <button type="button" class="nav-link" aria-current={active === section.id ? "location" : undefined} onclick={() => jump(section.id)}>
              {tr(section.label)}
            </button>
          </li>
        {/each}
      </ul>
    </div>
    {/if}
  {/each}
</nav>

<style>
  .settings-nav { align-items: center; background: color-mix(in srgb, var(--paper) 94%, transparent); backdrop-filter: blur(8px); border-block-end: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: .25rem .2rem; inset-block-start: 0; margin-block-end: .5rem; padding-block: .6rem; position: sticky; z-index: 5; }
  .nav-search { background: var(--paper); border: 1px solid var(--line-strong); border-radius: 999px; color: var(--ink); flex: 1 1 100%; font: inherit; font-size: .82rem; margin-block-end: .2rem; min-height: 36px; padding: .35rem .85rem; }
  .nav-search:focus-visible { outline: 2px solid var(--primary); outline-offset: 1px; }
  .nav-count { color: var(--muted); flex: 1 1 100%; font-size: .74rem; }
  .nav-count:empty { display: none; }
  .nav-group { align-items: center; display: contents; }
  .nav-group + .nav-group::before { background: var(--line-strong); content: ""; height: 1.1rem; margin-inline: .35rem; width: 1px; }
  .nav-group-label { block-size: 1px; clip-path: inset(50%); inline-size: 1px; overflow: hidden; position: absolute; white-space: nowrap; }
  ul { display: contents; list-style: none; margin: 0; padding: 0; }
  .nav-link { background: transparent; border: 1px solid transparent; border-radius: 999px; color: var(--ink); cursor: pointer; font: inherit; font-size: .78rem; font-weight: 600; padding: .3rem .65rem; }
  .nav-link:hover { background: var(--accent-soft); }
  .nav-link[aria-current="location"] { background: var(--accent-soft); border-color: var(--primary); }
  .nav-link:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  @media (max-width: 600px) {
    .settings-nav { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; }
    .nav-link { white-space: nowrap; }
  }
</style>
