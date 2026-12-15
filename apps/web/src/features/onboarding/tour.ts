import {
  SERVICE_COUNT,
  SERVICE_COUNT_WORD,
  SERVICE_VIEWS,
} from "@spoolsync/web-shared/features/services/services";
import { getLocale, t, type MessageKey } from "@spoolsync/web-shared/i18n";

const apiWriteNames = SERVICE_VIEWS.filter((service) => service.apiWriteInBrowser).map(
  (service) => service.connectionName,
);

export interface ShellTourStep {
  /** Names the step's `app.tour.<id>.*` messages. */
  id: string;
  /** The step's heading in the current language. */
  readonly title: string;
  /** The step's text in the current language. */
  readonly body: string;
  /** Hash route the step shows, without `#/`. */
  route: string;
  /**
   * Elements to highlight, best first; the first visible match wins. The shell marks its own
   * controls with `data-tour`, so the tour never depends on another screen's markup.
   */
  targets: readonly string[];
}

const nav = (id: string) => `[data-tour="nav-${id}"]`;
const MORE = '[data-tour="nav-more"]';

/** A step whose text is read in the current language each time it is shown. */
function step(
  id: string,
  route: string,
  targets: readonly string[],
  params: () => Record<string, string | number> = () => ({}),
): ShellTourStep {
  return {
    id,
    route,
    targets,
    get title() {
      return t(`app.tour.${id}.title` as MessageKey);
    },
    get body() {
      return t(`app.tour.${id}.body` as MessageKey, params());
    },
  };
}

export const TOUR_STEPS: readonly ShellTourStep[] = [
  // English spells the number out, as the rest of the site does; other languages show digits.
  step("welcome", "inventory", [nav("inventory")], () => ({
    word: getLocale() === "en" ? SERVICE_COUNT_WORD : SERVICE_COUNT,
  })),
  step("sources", "load", ['[data-tour="sources"]']),
  step("browse", "inventory", ["#main-content input[type=search]", nav("inventory")]),
  step("sync", "review", [nav("review")], () => ({
    services: new Intl.ListFormat(getLocale(), { type: "conjunction" }).format(apiWriteNames),
  })),
  step("health", "tools", [nav("tools")]),
  step("insights", "insights", [nav("insights"), MORE]),
  step("settings", "settings", [nav("settings")]),
  step("find", "inventory", ['[data-tour="palette"]', MORE]),
];

/** Keeps a step number inside the tour, or null to end it. */
export function tourStep(index: number): ShellTourStep | null {
  return Number.isInteger(index) ? (TOUR_STEPS[index] ?? null) : null;
}
