import { enableBackdropDismiss } from "@spoolsync/web-shared/browser/dialog-dismiss";
import { h } from "@spoolsync/web-shared/browser/dom-elements";
import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";
import {
  CHANGELOG_PAGE_URL,
  SECTION_KIND_LABELS,
  filterReleases,
  findRelease,
  isOlderThanLatest,
  parseChangelog,
  presentKinds,
  releasesSince,
  type ChangelogRelease,
  type SectionKind,
} from "@spoolsync/web-shared/features/changelog/changelog";

import { READ_KEY, SEEN_KEY } from "./announce-update";
import {
  CLOSE_ICON,
  KIND_ICONS,
  icon,
  link,
  reducedMotion,
  renderRelease,
} from "./changelog-release-view";
import { fetchChangelog, readCache } from "./changelog-source";

/** Releases drawn in the dialog; older ones are one link away on GitHub. */
const MAX_RELEASES = 20;
/** The newest releases start expanded; the rest are collapsed so the list stays scannable. */
const OPEN_BY_DEFAULT = 2;

interface Elements {
  dialog: HTMLDialogElement;
  title: HTMLElement;
  sub: HTMLElement;
  badge: HTMLElement;
  search: HTMLInputElement;
  chips: HTMLElement;
  scroller: HTMLElement;
  nav: HTMLElement;
  content: HTMLElement;
  live: HTMLElement;
}

interface ViewState {
  releases: ChangelogRelease[];
  current: string;
  /** The version the visitor last opened the changelog at, read before this visit overwrote it. */
  seen: string | null;
  kinds: Set<SectionKind>;
  query: string;
  note: string | null;
}

let elements: Elements | undefined;
let opener: HTMLElement | null = null;
let view: ViewState | undefined;
let observer: IntersectionObserver | undefined;
let requestId = 0;

function setActiveNav(index: number | null): void {
  if (!elements) return;
  for (const chip of elements.nav.querySelectorAll<HTMLElement>("[data-target]")) {
    const active = Number(chip.dataset["target"]) === index;
    if (active) {
      chip.setAttribute("aria-current", "true");
      // Keep the active chip in view when the list of chips scrolls sideways.
      const { nav } = elements;
      const left = chip.offsetLeft - nav.clientWidth / 2 + chip.offsetWidth / 2;
      nav.scrollTo({ left, behavior: reducedMotion() ? "auto" : "smooth" });
    } else chip.removeAttribute("aria-current");
  }
}

function jumpTo(index: number): void {
  if (!elements) return;
  const target = elements.content.querySelector<HTMLDetailsElement>(`#cl-release-${index}`);
  if (!target) return;
  target.open = true;
  target.scrollIntoView({
    block: "start",
    behavior: reducedMotion() ? "auto" : "smooth",
  });
  setActiveNav(index);
  target.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
}

function observeReleases(): void {
  observer?.disconnect();
  observer = undefined;
  if (!elements || typeof IntersectionObserver === "undefined") return;
  const visible = new Set<number>();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = Number((entry.target as HTMLElement).dataset["index"]);
        if (entry.isIntersecting) visible.add(index);
        else visible.delete(index);
      }
      if (visible.size) setActiveNav(Math.min(...visible));
    },
    { root: elements.scroller, rootMargin: "0px 0px -65% 0px", threshold: 0 },
  );
  for (const release of elements.content.querySelectorAll(".cl-release")) observer.observe(release);
}

function renderChips(releases: readonly ChangelogRelease[]): void {
  if (!elements || !view) return;
  const kinds = presentKinds(releases);
  elements.chips.replaceChildren(
    ...kinds.map((kind) => {
      const chip = h(
        "button",
        {
          type: "button",
          class: "cl-chip",
          "data-kind": kind,
          "aria-pressed": String(view!.kinds.has(kind)),
        },
        icon(KIND_ICONS[kind]),
        SECTION_KIND_LABELS[kind],
      );
      chip.addEventListener("click", () => {
        if (!view) return;
        if (view.kinds.has(kind)) view.kinds.delete(kind);
        else view.kinds.add(kind);
        chip.setAttribute("aria-pressed", String(view.kinds.has(kind)));
        renderList();
      });
      return chip;
    }),
  );
  elements.chips.hidden = kinds.length < 2;
}

function updateBadge(): void {
  if (!elements || !view) return;
  const news = releasesSince(view.releases, view.seen);
  elements.badge.className = news.length ? "cl-badge cl-badge-new" : "cl-badge";
  elements.badge.textContent = news.length
    ? `${news.length} new since v${view.seen}`
    : view.releases.length
      ? "You are up to date"
      : "";
  elements.badge.hidden = !elements.badge.textContent;
}

/** Draws the (filtered) release list and the jump chips from the current view state. */
function renderList(): void {
  if (!elements || !view) return;
  const { content, nav } = elements;
  const all = view.releases.slice(0, MAX_RELEASES);
  const filtering = view.kinds.size > 0 || view.query.trim() !== "";
  const shown = filterReleases(all, { kinds: view.kinds, query: view.query });
  const known = findRelease(view.releases, view.current);
  const newVersions = new Set(releasesSince(view.releases, view.seen).map((r) => r.version));
  const status = !view.releases.length
    ? null
    : !known
      ? `Version ${view.current} is not in the changelog yet, so it includes changes that have not been released.`
      : isOlderThanLatest(view.releases, view.current)
        ? `A newer version, ${view.releases[0]!.version}, is available. Reload the page to get it.`
        : null;

  content.setAttribute("aria-busy", "false");
  const parts: Node[] = [];
  for (const message of [view.note, status])
    if (message) parts.push(h("p", { class: "cl-note", role: "status" }, message));
  if (shown.length) {
    parts.push(
      ...shown.map((release, index) =>
        renderRelease(
          release,
          index,
          view!.current,
          filtering || index < OPEN_BY_DEFAULT,
          newVersions.has(release.version),
        ),
      ),
    );
  } else if (view.releases.length) {
    const clear = h("button", { type: "button", class: "cl-button" }, "Clear search and filters");
    clear.addEventListener("click", () => {
      if (!view || !elements) return;
      view.kinds.clear();
      view.query = "";
      elements.search.value = "";
      for (const chip of elements.chips.querySelectorAll("[aria-pressed]"))
        chip.setAttribute("aria-pressed", "false");
      renderList();
      elements.search.focus();
    });
    parts.push(
      h(
        "div",
        { class: "cl-empty" },
        h("p", {}, "No changes match."),
        h("p", { class: "cl-muted" }, "Try a different word or turn off a type filter."),
        clear,
      ),
    );
  } else {
    parts.push(h("p", { class: "cl-empty" }, "The changelog has no releases yet."));
  }
  parts.push(
    h(
      "p",
      { class: "cl-footer" },
      link(
        CHANGELOG_PAGE_URL,
        view.releases.length > all.length
          ? "See all releases on GitHub"
          : "Open the changelog on GitHub",
      ),
    ),
  );
  content.replaceChildren(...parts);

  nav.replaceChildren(
    ...shown.map((release, index) => {
      const chip = h(
        "button",
        {
          type: "button",
          class: "cl-nav-chip",
          "data-target": String(index),
          "aria-label": `Jump to version ${release.version}`,
        },
        `v${release.version}`,
      );
      chip.addEventListener("click", () => jumpTo(index));
      return chip;
    }),
  );
  nav.hidden = shown.length < 2;
  if (shown.length) setActiveNav(0);
  elements.live.textContent = filtering
    ? shown.length
      ? `Showing ${shown.length} ${shown.length === 1 ? "release" : "releases"}.`
      : "No changes match."
    : "";
  elements.scroller.scrollTop = 0;
  observeReleases();
  updateBadge();
}

function showSkeleton(): void {
  if (!elements) return;
  elements.content.setAttribute("aria-busy", "true");
  elements.nav.hidden = true;
  elements.badge.hidden = true;
  elements.content.replaceChildren(
    h("p", { class: "sr-only", role: "status" }, "Loading the changelog…"),
    ...[0, 1].map(() =>
      h(
        "div",
        { class: "cl-skeleton", "aria-hidden": "true" },
        h("span", { class: "cl-skel-line cl-skel-title" }),
        h("span", { class: "cl-skel-line" }),
        h("span", { class: "cl-skel-line" }),
        h("span", { class: "cl-skel-line cl-skel-short" }),
      ),
    ),
  );
}

function showError(reason: string): void {
  if (!elements) return;
  elements.content.setAttribute("aria-busy", "false");
  elements.nav.hidden = true;
  elements.badge.hidden = true;
  elements.chips.hidden = true;
  const retry = h("button", { type: "button", class: "cl-button cl-button-primary" }, "Try again");
  retry.addEventListener("click", () => void load());
  elements.content.replaceChildren(
    h(
      "div",
      { id: "changelog-error", class: "cl-error", role: "alert" },
      h("p", { class: "cl-error-title" }, "Could not load the changelog"),
      h("p", { class: "cl-muted" }, reason),
      h(
        "div",
        { class: "cl-error-actions" },
        retry,
        link(CHANGELOG_PAGE_URL, "Open it on GitHub", "cl-link-button"),
      ),
    ),
  );
  retry.focus();
}

function show(text: string, note: string | null): void {
  if (!view) return;
  view.releases = parseChangelog(text);
  const { current } = view;
  if (view.releases.some((release) => release.version === current)) write(local, READ_KEY, current);
  view.note = note;
  renderChips(view.releases.slice(0, MAX_RELEASES));
  renderList();
}

function describeFailure(error: unknown): string {
  return error instanceof Error && error.name !== "AbortError" && error.name !== "TimeoutError"
    ? error.message
    : "It took too long to answer.";
}

/** Shows the saved copy at once when there is one, then refreshes it from GitHub. */
async function load(): Promise<void> {
  if (!view) return;
  const id = ++requestId;
  const cached = readCache();
  if (cached) show(cached.text, null);
  else showSkeleton();
  try {
    const text = await fetchChangelog();
    if (id === requestId) show(text, null);
  } catch (error) {
    if (id !== requestId) return;
    const reason = describeFailure(error);
    if (cached)
      show(
        cached.text,
        `Could not reach GitHub (${reason}) Showing the copy saved on ${new Date(cached.fetchedAt).toLocaleDateString()}.`,
      );
    else showError(reason);
  }
}

function ensureDialog(): Elements {
  if (elements) return elements;
  const title = h(
    "h2",
    { id: "changelog-title", class: "cl-heading", tabindex: "-1" },
    "What's new",
  );
  const sub = h(
    "p",
    { id: "changelog-sub", class: "cl-sub" },
    "Read from SpoolSync's changelog on GitHub.",
  );
  const badge = h("span", { class: "cl-badge", role: "status" });
  const close = h(
    "button",
    {
      type: "button",
      commandfor: "changelog-dialog",
      command: "close",
      class: "cl-close",
      "aria-label": "Close changelog",
    },
    icon(CLOSE_ICON),
  );
  const search = h("input", {
    id: "changelog-search",
    type: "search",
    class: "cl-search",
    placeholder: "Search changes",
    autocomplete: "off",
    autocorrect: "off",
    autocapitalize: "none",
    spellcheck: "false",
    enterkeyhint: "search",
    "aria-label": "Search the changelog",
  });
  const chips = h("div", {
    class: "cl-chips",
    role: "group",
    "aria-label": "Show only these types of change",
    hidden: "",
  });
  const nav = h("nav", {
    class: "cl-nav",
    "aria-label": "Jump to a release",
    hidden: "",
  });
  const live = h("p", {
    id: "changelog-live",
    class: "sr-only",
    role: "status",
    "aria-live": "polite",
  });
  const content = h("div", { id: "changelog-content", class: "cl-content" });
  const scroller = h(
    "div",
    {
      class: "cl-scroll",
      tabindex: "0",
      role: "region",
      "aria-label": "Release notes",
    },
    nav,
    live,
    content,
  );
  const dialog = h(
    "dialog",
    {
      id: "changelog-dialog",
      class: "cl-dialog",
      closedby: "any",
      "aria-labelledby": "changelog-title",
      "aria-describedby": "changelog-sub",
    },
    h(
      "div",
      { class: "cl-shell" },
      h(
        "header",
        { class: "cl-header" },
        h("span", { class: "cl-grabber", "aria-hidden": "true" }),
        h("div", { class: "cl-titlebar" }, h("div", { class: "cl-titles" }, title, sub), close),
        h("div", { class: "cl-status" }, badge),
        h("div", { class: "cl-tools" }, search, chips),
      ),
      scroller,
    ),
  );
  elements = {
    dialog,
    title,
    sub,
    badge,
    search,
    chips,
    scroller,
    nav,
    content,
    live,
  };
  enableBackdropDismiss(dialog);
  let timer: ReturnType<typeof setTimeout> | undefined;
  dialog.addEventListener("close", () => {
    // A search typed just before closing must not apply to the dialog's next opening.
    clearTimeout(timer);
    requestId += 1;
    observer?.disconnect();
    observer = undefined;
    const target = opener;
    opener = null;
    if (target?.isConnected) target.focus();
  });
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!view) return;
      view.query = search.value;
      renderList();
    }, 120);
  });
  document.body.append(dialog);
  return elements;
}

/** Opens the changelog: shows what was saved last time at once, then refreshes it from GitHub. */
export async function openChangelog(current: string): Promise<void> {
  const parts = ensureDialog();
  if (!parts.dialog.open) {
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  view = {
    releases: [],
    current,
    seen: read(local, READ_KEY),
    kinds: new Set(),
    query: "",
    note: null,
  };
  parts.search.value = "";
  parts.chips.replaceChildren();
  parts.chips.hidden = true;
  if (!parts.dialog.open) parts.dialog.showModal();
  parts.title.focus({ preventScroll: true });
  write(local, SEEN_KEY, current);
  await load();
}
