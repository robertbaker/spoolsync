/**
 * Opens a screen and scrolls to one of its headings. Screens load lazily, so the heading is waited
 * for briefly; a section that never appears leaves the screen at its top.
 */
export function revealSection(route: string, targetId: string): void {
  location.hash = `/${route}`;
  const deadline = performance.now() + 3000;
  const seek = (): void => {
    const heading = document.getElementById(targetId);
    if (!heading) {
      if (performance.now() < deadline) requestAnimationFrame(seek);
      return;
    }
    // A collapsed panel is opened, as if its heading had been clicked.
    heading.querySelector<HTMLElement>('[aria-expanded="false"]')?.click();
    heading.scrollIntoView({ block: "start" });
    if (heading.tabIndex < 0) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  };
  // Two frames: the route's own scroll-to-top and heading focus run first.
  requestAnimationFrame(() => requestAnimationFrame(seek));
}
