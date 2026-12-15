import type { ReferenceFilament } from "@spoolsync/core/core/reference";

/** Spool cards drawn at once on the Reference panel; "Show more" draws the next batch. */
export const REFERENCE_PAGE = 25;

/** A reference record's display name: brand, material and color (or product line). */
export const referenceName = (reference: ReferenceFilament, withName = false) =>
  [
    reference.vendor,
    reference.material,
    withName ? reference.name : null,
    withName ? reference.colorName : (reference.colorName ?? reference.name),
  ]
    .filter(Boolean)
    .join(" ") || reference.id;

const number = (value: number) => value.toLocaleString("en", { maximumFractionDigits: 2 });

/** One-line facts about a reference record, for the barcode lookup and the match card. */
export function recordFacts(reference: ReferenceFilament): string {
  const range = (low: number | null, high: number | null, unit: string) =>
    low !== null && high !== null
      ? `${number(low)}–${number(high)} ${unit}`
      : low !== null || high !== null
        ? `${number((low ?? high) as number)} ${unit}`
        : null;
  return [
    reference.diameter !== null ? `${number(reference.diameter)} mm` : null,
    reference.initialWeight !== null ? `${number(reference.initialWeight)} g` : null,
    range(reference.nozzleTempMin, reference.nozzleTempMax, "°C nozzle"),
    range(reference.bedTempMin, reference.bedTempMax, "°C bed"),
    reference.density !== null ? `${number(reference.density)} g/cm³` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Drying advice, when the source gives it. SpoolSync keeps no drying field: information only. */
export function dryingText(reference: ReferenceFilament): string | null {
  if (reference.dryingTemp == null && reference.dryingHours == null) return null;
  return `Drying: ${[
    reference.dryingTemp != null ? `${number(reference.dryingTemp)} °C` : null,
    reference.dryingHours != null ? `${number(reference.dryingHours)} h` : null,
  ]
    .filter(Boolean)
    .join(" for ")}`;
}

/** The visitor's country from the browser language ("en-GB" is GB), or `null` when it says none. */
export function visitorRegion(language: string | undefined): string | null {
  const region = /^[a-z]{2,3}-([A-Za-z]{2})\b/.exec(language ?? "")?.[1];
  return region ? region.toUpperCase() : null;
}

export interface BuyLink {
  store: string;
  url: string;
  /** Set when the shop lists other countries only, so it may not deliver. */
  elsewhere: string | null;
}

/** Up to three shops, those that list the visitor's country first. Information only. */
export function buyLinks(reference: ReferenceFilament, region: string | null): BuyLink[] {
  const links = reference.buyLinks ?? [];
  const ships = (link: (typeof links)[number]) =>
    region && link.shipsTo.length ? link.shipsTo.includes(region) : null;
  return links
    .toSorted((x, y) => Number(ships(y) === true) - Number(ships(x) === true))
    .slice(0, 3)
    .map((link) => ({
      store: link.store,
      url: link.url,
      elsewhere: ships(link) === false ? region : null,
    }));
}

/** A link that opens on the source's own page; only `https:` addresses are linked. */
export const safeLink = (url: string | null | undefined): string | null =>
  url?.startsWith("https://") ? url : null;
