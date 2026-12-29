import type { ComparableField } from "@spoolsync/core/core/model";
import type { HealthIssue } from "@spoolsync/core/workflow";
import {
  LOCALE_CHANGED,
  formatDate,
  formatNumber,
  getLocale,
  initLocale,
  t,
  watchLanguageChanges,
  type Locale,
  type MessageKey,
  type MessageParams,
} from "@spoolsync/web-shared/i18n";
import { createSubscriber } from "svelte/reactivity";

import type { SavedGroupId } from "./features/settings/groups";

/**
 * Redraws whatever read text through these helpers when the language changes. The shared module
 * fires `LOCALE_CHANGED` only once the new catalogue has downloaded, so a template never shows a
 * half-loaded language. Outside a Svelte effect (plain functions, unit tests) it does nothing.
 */
const track = createSubscriber((update) => {
  document.addEventListener(LOCALE_CHANGED, update);
  return () => document.removeEventListener(LOCALE_CHANGED, update);
});

/** The chosen language; reading it in a template keeps the template in step with it. */
export function currentLocale(): Locale {
  track();
  return getLocale();
}

/** A translated message in the current language. */
export function tr(key: MessageKey, params: MessageParams = {}): string {
  track();
  return t(key, params);
}

/** A number in the current language's conventions. */
export function trNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  track();
  return formatNumber(value, options);
}

/** A date in the current language's conventions; an invalid date gives an empty string. */
export function trDate(
  value: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  track();
  return formatDate(value, options);
}

/** A saved-data group's name and description, by its id (`app.saved.<id>`). */
export function savedGroupLabel(id: SavedGroupId): string {
  return tr(`app.saved.${id}`);
}

export function savedGroupDescription(id: SavedGroupId): string {
  return tr(`app.saved.${id}.desc`);
}

/** A comparable field's label, such as "Remaining (g)". */
export function fieldLabel(field: ComparableField): string {
  return tr(`app.field.${field}`);
}

/** A health check's short name, such as "No brand". */
export function healthIssueLabel(issue: HealthIssue): string {
  return tr(`health.factor.${issue}`);
}

/** Applies the stored language to `<html lang>` and follows changes made in other tabs. */
export function startLanguage(): void {
  initLocale();
  watchLanguageChanges();
}
