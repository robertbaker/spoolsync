/**
 * Filters the Settings page by what each section says. It reads the rendered text, so it always
 * matches the visitor's language and whatever the panels currently show, with no separate index to
 * keep in step.
 */
export interface SettingsSearchResult {
  /** Heading ids of the sections that match; `null` when no search is active. */
  matches: Set<string> | null;
  count: number;
}

function normalize(text: string): string {
  return text.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

export function applySettingsSearch(root: HTMLElement, query: string): SettingsSearchResult {
  const terms = normalize(query).split(" ").filter(Boolean);
  const sections = root.querySelectorAll<HTMLElement>(".settings-section");
  const matches = new Set<string>();
  for (const section of sections) {
    const text = normalize(section.textContent ?? "");
    const hit = terms.every((term) => text.includes(term));
    section.hidden = terms.length > 0 && !hit;
    const id = section.querySelector("h2")?.id;
    if (hit && id) matches.add(id);
  }
  for (const group of root.querySelectorAll<HTMLElement>(".settings-group")) {
    group.hidden = terms.length > 0 && !group.querySelector(".settings-section:not([hidden])");
  }
  return {
    matches: terms.length ? matches : null,
    count: terms.length ? matches.size : sections.length,
  };
}
