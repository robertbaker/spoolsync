<script lang="ts">
  import { onMount } from "svelte";

  import { tr } from "../../i18n";
  import { SETTINGS_GROUPS } from "./settings-sections";

  let {
    query = $bindable(""),
    height = $bindable(0),
    matches,
    count,
  }: {
    query?: string;
    height?: number;
    /** Heading ids of the sections the search keeps; `null` when not searching. */
    matches: Set<string> | null;
    count: number;
  } = $props();

  let active = $state<string>(SETTINGS_GROUPS[0]!.sections[0]!.id);

  function jump(id: string): void {
    const heading = document.getElementById(id);
    if (!heading) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading
      .closest("section")
      ?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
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

<nav class="settings-nav" aria-label={tr("app.set.nav")} bind:offsetHeight={height}>
  <input
    class="nav-search"
    type="search"
    enterkeyhint="search"
    bind:value={query}
    placeholder={tr("app.set.search.placeholder")}
    aria-label={tr("app.set.search")}
    autocomplete="off"
    onkeydown={(event) => {
      if (event.key === "Escape" && query) {
        query = "";
        event.stopPropagation();
      }
    }}
  />
  <span class="nav-count" role="status" aria-live="polite">
    {matches ? tr("app.set.search.count", { count }) : ""}
  </span>
  <div class="nav-links">
    {#each SETTINGS_GROUPS as group (group.id)}
      {@const visible = group.sections.filter((section) => !matches || matches.has(section.id))}
      {#if visible.length}
        <div class="nav-group" role="group" aria-labelledby="settings-nav-{group.id}">
          <span class="nav-group-label" id="settings-nav-{group.id}">{tr(group.label)}</span>
          <ul>
            {#each visible as section (section.id)}
              <li>
                <button
                  type="button"
                  class="nav-link"
                  aria-current={active === section.id ? "location" : undefined}
                  onclick={() => jump(section.id)}
                >
                  {tr(section.label)}
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    {/each}
  </div>
</nav>

<style>
  .settings-nav {
    background: var(--canvas);
    border-block-end: 1px solid var(--line);
    display: grid;
    gap: 0.25rem;
    grid-template-columns: minmax(0, 1fr);
    inset-block-start: var(--app-topbar-height, 0px);
    margin-block-end: 0.5rem;
    padding-block: 0.6rem;
    position: sticky;
    z-index: 5;
  }
  .nav-search {
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    color: var(--ink);
    font: inherit;
    font-size: 0.82rem;
    inline-size: 100%;
    min-height: 36px;
    padding: 0.35rem 0.85rem;
  }
  .nav-search:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .nav-count {
    color: var(--muted);
    font-size: 0.74rem;
  }
  .nav-count:empty,
  .nav-links:empty {
    display: none;
  }
  .nav-links {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.2rem;
    padding: 0.25rem;
  }
  .nav-group {
    align-items: center;
    display: contents;
  }
  .nav-group + .nav-group::before {
    background: var(--line-strong);
    content: "";
    height: 1.1rem;
    margin-inline: 0.35rem;
    width: 1px;
  }
  .nav-group-label {
    block-size: 1px;
    clip-path: inset(50%);
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
  ul {
    display: contents;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .nav-link {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 999px;
    color: var(--ink);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.3rem 0.65rem;
    transition:
      background-color 120ms ease,
      border-color 120ms ease,
      scale 140ms ease-out;
  }
  .nav-link:hover {
    background: var(--accent-soft);
  }
  @media (prefers-reduced-motion: no-preference) {
    .nav-link:active {
      scale: 0.96;
    }
  }
  .nav-link[aria-current="location"] {
    background: var(--accent-soft);
    border-color: var(--primary);
  }
  .nav-link:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  @media (max-width: 600px) {
    .nav-links {
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x proximity;
      scrollbar-width: thin;
    }
    .nav-links > *,
    .nav-links li {
      flex-shrink: 0;
      scroll-snap-align: start;
    }
    .nav-link {
      white-space: nowrap;
    }
  }
</style>
