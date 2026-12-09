import type { SpoolValues } from "../../core/compare";
import {
  identityKey,
  filamentIdentity,
  metadataKey,
  norm,
  type FilamentIdentity,
} from "./filament-identity";
import {
  defaultDensity,
  middle,
  colorParams,
  existingHexes,
  filamentTemps,
  hasTempRanges,
  integerTemperature,
  temperatureParams,
  type FilamentTemps,
} from "./filament-policy";
import { limitText, type LimitWarn } from "./limits";
import type { SpoolmanFilament, SpoolmanVendor } from "./schema";
import type { SpoolmanWriteClient } from "./write-client";

const sameTemps = (a: FilamentTemps, b: FilamentTemps) =>
  a.nozzleTempMin === b.nozzleTempMin &&
  a.nozzleTempMax === b.nozzleTempMax &&
  a.bedTempMin === b.bedTempMin &&
  a.bedTempMax === b.bedTempMax;

/**
 * A single incoming temperature (min equals max) is what a server without ranges would have stored,
 * so it matches a candidate range with that midpoint. Incoming ranges still match exactly.
 */
const compatibleTemps = (candidate: FilamentTemps, incoming: FilamentTemps) => {
  const axis = (
    cMin: number | null,
    cMax: number | null,
    iMin: number | null,
    iMax: number | null,
  ) =>
    iMin !== null && iMin === iMax ? middle(cMin, cMax) === iMin : cMin === iMin && cMax === iMax;
  return (
    axis(
      candidate.nozzleTempMin,
      candidate.nozzleTempMax,
      incoming.nozzleTempMin,
      incoming.nozzleTempMax,
    ) && axis(candidate.bedTempMin, candidate.bedTempMax, incoming.bedTempMin, incoming.bedTempMax)
  );
};

/** Per-apply catalog: resolves vendors and reuses only compatible filament definitions. */
export class FilamentCatalog {
  private readonly vendorsByName: Map<string, SpoolmanVendor>;
  private readonly filamentsByIdentity = new Map<string, Map<number, SpoolmanFilament>>();
  /**
   * Spoolman-NG filaments carry temperature ranges; learned from `/info` or any filament that has a
   * range.
   */
  private ranges = false;
  private readonly client: Pick<
    SpoolmanWriteClient,
    "createVendor" | "updateVendor" | "createFilament"
  >;

  constructor(
    client: Pick<SpoolmanWriteClient, "createVendor" | "updateVendor" | "createFilament">,
    vendors: SpoolmanVendor[],
    filaments: SpoolmanFilament[],
  ) {
    this.client = client;
    this.vendorsByName = new Map(vendors.map((vendor) => [norm(vendor.name), vendor]));
    for (const filament of filaments) this.rememberFilament(filament);
  }

  /** Whether the server is Spoolman-NG, which stores temperature ranges. */
  get hasRanges(): boolean {
    return this.ranges;
  }
  markRanges(): void {
    this.ranges = true;
  }

  rememberFilament(filament: SpoolmanFilament): void {
    if (hasTempRanges(filament)) this.ranges = true;
    const key = identityKey(filamentIdentity(filament));
    const bucket = this.filamentsByIdentity.get(key) ?? new Map<number, SpoolmanFilament>();
    bucket.set(filament.id, filament);
    this.filamentsByIdentity.set(key, bucket);
  }
  forgetFilament(filament: SpoolmanFilament): void {
    const key = identityKey(filamentIdentity(filament));
    const bucket = this.filamentsByIdentity.get(key);
    bucket?.delete(filament.id);
    if (!bucket?.size) this.filamentsByIdentity.delete(key);
  }
  async vendorId(
    rawName: string | null,
    template?: SpoolmanVendor | null,
    warn?: LimitWarn,
  ): Promise<number | null> {
    if (!rawName?.trim()) return null;
    const name = limitText("vendor name", rawName, warn);
    const existing = this.vendorsByName.get(norm(name));
    if (existing) {
      if (existing.name.trim() !== name.trim()) {
        const updated = await this.client.updateVendor(existing.id, { name: name.trim() });
        this.vendorsByName.set(norm(updated.name), updated);
        return updated.id;
      }
      return existing.id;
    }
    // Recreating the template filament's own vendor keeps what the vendor record carried.
    const same = template && norm(template.name) === norm(name) ? template : undefined;
    const created: SpoolmanVendor = await this.client.createVendor({
      name: name.trim(),
      ...(same
        ? {
            comment: same.comment ?? null,
            empty_spool_weight: same.empty_spool_weight ?? null,
            external_id: same.external_id ?? null,
            extra: structuredClone(same.extra ?? {}),
          }
        : {}),
    });
    this.vendorsByName.set(norm(name), created);
    return created.id;
  }

  /** Finds a filament with these attributes, or creates one. */
  async filamentFor(
    values: Pick<
      SpoolValues,
      | "vendor"
      | "material"
      | "name"
      | "colors"
      | "diameter"
      | "density"
      | "upc"
      | "initialWeight"
      | "emptySpoolWeight"
      | "price"
      | "nozzleTempMin"
      | "nozzleTempMax"
      | "bedTempMin"
      | "bedTempMax"
    >,
    direction: "coaxial" | "longitudinal" = "coaxial",
    template?: SpoolmanFilament,
    warn?: LimitWarn,
  ): Promise<SpoolmanFilament> {
    values = {
      ...values,
      material: limitText("material", values.material, warn),
      name: limitText("filament name", values.name, warn),
      upc: limitText("article number", values.upc, warn),
      // Spoolman stores whole degrees, so candidates are matched against what a write would store.
      nozzleTempMin: integerTemperature(values.nozzleTempMin),
      nozzleTempMax: integerTemperature(values.nozzleTempMax),
      bedTempMin: integerTemperature(values.bedTempMin),
      bedTempMax: integerTemperature(values.bedTempMax),
    };
    const identity: FilamentIdentity = {
      vendorId: await this.vendorId(values.vendor, template?.vendor, warn),
      material: values.material,
      name: values.name,
      colors: values.colors,
      colorDirection: values.colors.length > 1 ? direction : null,
      diameter: values.diameter ?? 1.75,
      density: values.density ?? defaultDensity(values.material),
      upc: values.upc,
      nozzleTemp: middle(values.nozzleTempMin, values.nozzleTempMax),
      bedTemp: middle(values.bedTempMin, values.bedTempMax),
    };
    const key = identityKey(identity);
    const candidates = Array.from(this.filamentsByIdentity.get(key)?.values() ?? []).toSorted(
      (a, b) => a.id - b.id,
    );
    // An exact temperature match wins over a single-value midpoint match; ties go to the lowest id.
    const usable = (candidate: SpoolmanFilament) =>
      (!template || metadataKey(candidate) === metadataKey(template)) &&
      (!!values.initialWeight || candidate.weight == null) &&
      (values.price !== null || candidate.price == null) &&
      (values.emptySpoolWeight !== null || candidate.spool_weight == null);
    const existing = !this.ranges
      ? candidates.find(usable)
      : (candidates.find((c) => usable(c) && sameTemps(filamentTemps(c), values)) ??
        candidates.find((c) => usable(c) && compatibleTemps(filamentTemps(c), values)));
    if (existing) return existing;
    const created = await this.client.createFilament({
      name: values.name,
      vendor_id: identity.vendorId,
      material: values.material,
      density: values.density ?? defaultDensity(values.material),
      diameter: identity.diameter,
      // Spoolman requires a filament weight above 0, so 0 is left unset.
      weight: values.initialWeight || null,
      price: values.price,
      spool_weight: values.emptySpoolWeight,
      article_number: values.upc,
      ...temperatureParams(values, this.ranges, warn),
      ...colorParams(values.colors, direction, existingHexes(template)),
      ...(template
        ? {
            comment: template.comment ?? null,
            external_id: template.external_id ?? null,
            extra: structuredClone(template.extra ?? {}),
          }
        : {}),
    });
    this.rememberFilament(created);
    return created;
  }
}
