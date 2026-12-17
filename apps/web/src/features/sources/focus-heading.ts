import { tick } from "svelte";

/** Keeps keyboard focus on the page when the control that had it removed itself. */
export async function focusHeading(id: string): Promise<void> {
  await tick();
  const heading = document.getElementById(id);
  if (!heading) return;
  heading.setAttribute("tabindex", "-1");
  heading.focus({ preventScroll: true });
}
