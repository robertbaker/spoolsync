import { h } from "@spoolsync/web-shared/browser/dom-elements";
import {
  countItems,
  sectionKind,
  shortHash,
  type ChangelogRelease,
  type SectionKind,
} from "@spoolsync/web-shared/features/changelog/changelog";

/** Builds the DOM for the changelog dialog's icons, links and release sections. */

const SVG_NS = "http://www.w3.org/2000/svg";

/** 24 by 24 stroke icons, one per kind of change, so a section never relies on color alone. */
export const KIND_ICONS: Record<SectionKind, string> = {
  breaking: "M12 3 2.5 20h19L12 3z M12 10v4 M12 17v.01",
  features:
    "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M18 6l-2.5 2.5 M8.5 15.5 6 18",
  fixes:
    "M8 9h8v6a4 4 0 0 1-8 0V9z M9 9a3 3 0 0 1 6 0 M4 12h4 M16 12h4 M5 7l3 2 M19 7l-3 2 M5 19l3-2 M19 19l-3-2",
  performance: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  docs: "M6 3h9l4 4v14H6V3z M14 3v5h5 M9 13h7 M9 17h7",
  maintenance:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2",
  other: "M5 7h.01 M9 7h10 M5 12h.01 M9 12h10 M5 17h.01 M9 17h10",
};
export const CLOSE_ICON = "M6 6l12 12 M18 6 6 18";

export function icon(path: string, extra = ""): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `cl-icon ${extra}`.trim());
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const shape = document.createElementNS(SVG_NS, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

export const link = (href: string, label: string, extra = "") =>
  h(
    "a",
    {
      href,
      target: "_blank",
      rel: "noopener noreferrer",
      class: `cl-link ${extra}`.trim(),
    },
    label,
  );

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function renderRelease(
  release: ChangelogRelease,
  index: number,
  current: string,
  open: boolean,
  isNew: boolean,
): HTMLElement {
  const total = countItems(release);
  const summary = h(
    "summary",
    { class: "cl-release-summary" },
    h(
      "span",
      { class: "cl-release-title" },
      h("span", { class: "cl-version" }, `v${release.version}`),
      release.date
        ? h("time", { class: "cl-date", datetime: release.date }, formatDate(release.date))
        : null,
    ),
    h(
      "span",
      { class: "cl-release-meta" },
      isNew ? h("span", { class: "cl-pill cl-pill-new" }, "New") : null,
      release.version === current
        ? h("span", { class: "cl-pill cl-pill-current" }, "You are here")
        : null,
      h("span", { class: "cl-count" }, `${total} ${total === 1 ? "change" : "changes"}`),
    ),
    icon("M6 9l6 6 6-6", "cl-chevron"),
  );
  return h(
    "details",
    {
      class: "cl-release",
      id: `cl-release-${index}`,
      "data-index": String(index),
      ...(open ? { open: "" } : {}),
    },
    summary,
    h(
      "div",
      { class: "cl-release-body" },
      ...release.sections.map((section) => renderSection(section, release)),
      release.url
        ? h("p", { class: "cl-compare" }, link(release.url, "Compare changes on GitHub"))
        : null,
    ),
  );
}

function renderSection(section: ChangelogRelease["sections"][number], release: ChangelogRelease) {
  const kind = sectionKind(section.title);
  return h(
    "section",
    {
      class: "cl-section",
      "data-kind": kind,
      "aria-label": `${section.title}, version ${release.version}`,
    },
    h(
      "h3",
      { class: "cl-section-title" },
      icon(KIND_ICONS[kind]),
      h("span", {}, section.title),
      h("span", { class: "cl-section-count" }, String(section.items.length)),
    ),
    h(
      "ul",
      { class: "cl-items" },
      ...section.items.map((item) =>
        h(
          "li",
          { class: "cl-item" },
          item.scope ? h("span", { class: "cl-scope" }, item.scope) : null,
          h("span", { class: "cl-text" }, item.text),
          item.commits.length
            ? h(
                "span",
                { class: "cl-commits" },
                ...item.commits.map((commit) =>
                  commit.url
                    ? h(
                        "a",
                        {
                          href: commit.url,
                          target: "_blank",
                          rel: "noopener noreferrer",
                          class: "cl-hash",
                          "aria-label": `Commit ${shortHash(commit.hash)} on GitHub`,
                        },
                        shortHash(commit.hash),
                      )
                    : h("span", { class: "cl-hash" }, shortHash(commit.hash)),
                ),
              )
            : null,
        ),
      ),
    ),
  );
}

function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}
