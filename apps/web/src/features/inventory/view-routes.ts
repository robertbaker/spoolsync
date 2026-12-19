import { HEALTH_ISSUES, HEALTH_LABELS, type HealthIssue } from "@spoolsync/core/workflow";

import { healthIssueLabel, tr } from "../../i18n";
import {
  VIEW_PARAM,
  decodeViewParam,
  encodeViewParam,
  sanitizeSettings,
  type ViewSettings,
} from "./saved-views";

/**
 * Saved-view glue for the app's hash routes. The view rules (validation, naming, encoding) live in
 * `./saved-views`; this only maps them onto `#/inventory?…` addresses and the filters the app
 * screen supports.
 */

export const isHealthIssue = (value: unknown): value is HealthIssue =>
  typeof value === "string" && (HEALTH_ISSUES as readonly string[]).includes(value);

/** The status-line wording for a view's narrowing filter. */
export const insightLabel = (id: string): string =>
  id === "duplicates" || id === "watched" || id === "missing-price"
    ? tr(`views.insight.${id}`)
    : id in HEALTH_LABELS
      ? healthIssueLabel(id as HealthIssue)
      : id;

/**
 * The Inventory screen filters by health checks only. A view saved on the website with the
 * duplicates, watched or missing-price narrowing applies without it, and says so.
 */
export function supportedInsight(settings: ViewSettings): HealthIssue | undefined {
  return isHealthIssue(settings.insight) ? settings.insight : undefined;
}

/** The inventory hash for a health-check filter, or the plain route without one. */
export const inventoryHash = (issue: HealthIssue | undefined): string =>
  issue ? `#/inventory?${new URLSearchParams({ issue })}` : "#/inventory";

/** An address that opens the Inventory screen with these filters. `href` is the page's own address. */
export function inventoryShareUrl(href: string, settings: ViewSettings): string {
  const url = new URL(href);
  url.search = "";
  const query = new URLSearchParams({
    [VIEW_PARAM]: encodeViewParam(sanitizeSettings(settings)),
  });
  url.hash = `/inventory?${query}`;
  return url.toString();
}

export type SharedView =
  | { kind: "none" }
  | { kind: "damaged"; hash: string }
  | { kind: "view"; settings: ViewSettings; hash: string };

/**
 * Reads a shared view from an `#/inventory?view=…` hash. `hash` is the address to keep afterwards,
 * without the view parameter, so a reload does not apply it again.
 */
export function sharedViewFromHash(hash: string): SharedView {
  const [route = "", query = ""] = hash.replace(/^#/, "").split(/\?(.*)/s);
  if (route !== "/inventory") return { kind: "none" };
  const params = new URLSearchParams(query);
  if (!params.has(VIEW_PARAM)) return { kind: "none" };
  const settings = decodeViewParam(params.get(VIEW_PARAM));
  params.delete(VIEW_PARAM);
  const rest = params.toString();
  const next = `#${route}${rest ? `?${rest}` : ""}`;
  return settings ? { kind: "view", settings, hash: next } : { kind: "damaged", hash: next };
}
