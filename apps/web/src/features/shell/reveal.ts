/** Opens a screen and scrolls to its target after lazy loading. */
export function revealSection(route: string, targetId: string): void {
  const hash = `#/${route}`;
  location.hash = hash;
  const deadline = performance.now() + 3000;
  const seek = (): void => {
    if (location.hash !== hash) return;
    const target = document.getElementById(targetId);
    if (!target) {
      if (performance.now() < deadline) requestAnimationFrame(seek);
      return;
    }
    const changelog = targetId === "changelog-title" ? target.closest("section") : null;
    // The release notes toggle is beside its heading. Other disclosures use heading controls.
    if (changelog) {
      changelog
        .querySelector<HTMLButtonElement>('[aria-controls="changelog-body"][aria-expanded="false"]')
        ?.click();
    } else {
      target.querySelector<HTMLElement>('[aria-expanded="false"]')?.click();
    }
    (changelog ?? target).scrollIntoView({ block: "start" });
    if (target.tabIndex < 0) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  };
  // Two frames: the route's own scroll-to-top and heading focus run first.
  requestAnimationFrame(() => requestAnimationFrame(seek));
}
