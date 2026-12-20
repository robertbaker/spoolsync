/**
 * Keeps `aria-current="true"` in sync with a scrollspy `<nav>` whose links target sections on the
 * same page. Uses native `scroll-target-group` + `:target-current` when supported and falls back to
 * `IntersectionObserver` with a `.target-current` class.
 */
export function wireScrollspy(navSelector: string): void {
  const nav = document.querySelector<HTMLElement>(navSelector);
  if (!nav) return;

  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
  if (links.length === 0) return;

  if (CSS.supports("scroll-target-group: auto")) {
    const syncAriaCurrent = () => {
      const currentLink = nav.querySelector<HTMLAnchorElement>("a:target-current");
      for (const link of links) {
        link.setAttribute("aria-current", link === currentLink ? "true" : "false");
      }
    };
    syncAriaCurrent();
    document.addEventListener("scrollend", syncAriaCurrent);
    return;
  }

  const targets = links
    .map((link) => {
      const id = link.getAttribute("href")?.slice(1);
      return id ? document.getElementById(id) : null;
    })
    .filter((el): el is HTMLElement => el !== null);

  if (targets.length === 0 || !("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.getAttribute("id");
        for (const link of links) {
          const isActive = link.getAttribute("href") === `#${id}`;
          link.classList.toggle("target-current", isActive);
          link.setAttribute("aria-current", String(isActive));
        }
      }
    },
    { rootMargin: "-40% 0px -45% 0px", threshold: 0 },
  );

  for (const target of targets) {
    observer.observe(target);
  }
}
