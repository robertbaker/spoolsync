import type { PlannedChange } from "../../core/compare";
import type { ComparableField, LoadResult } from "../../core/model";
import { spoolstockLotNr } from "../../core/normalize";
import { norm } from "./filament-identity";
import { FILAMENT_FIELDS, hasDiameterOverride, hasTempRanges } from "./filament-policy";
import { newSpool, setField, setTemperatures, type Spool } from "./file-records";
import { encodeExtras } from "./schema";
import { linkExtras } from "./spool-links";

function hasRange(temps: {
  nozzleTempMin: number | null;
  nozzleTempMax: number | null;
  bedTempMin: number | null;
  bedTempMax: number | null;
}): boolean {
  const differs = (low: number | null, high: number | null) =>
    low !== null && high !== null && low !== high;
  return (
    differs(temps.nozzleTempMin, temps.nozzleTempMax) || differs(temps.bedTempMin, temps.bedTempMax)
  );
}

export interface SpoolmanFileExport {
  json: string;
  updated: number;
  created: number;
  total: number;
  warnings: string[];
}

/**
 * Every loaded Spoolman spool in API shape, with changes applied, plus new spools. New spools have
 * negative ids, since only Spoolman can assign real ones; they still link on the next run through
 * the Spoolstock lot number and extras.
 */
export function exportSpoolmanJson(
  loaded: LoadResult,
  changes: PlannedChange[],
): SpoolmanFileExport {
  const spools = loaded.spools.map((spool) => structuredClone(spool.raw) as Spool);
  const byId = new Map(spools.map((spool) => [String(spool["id"]), spool]));
  let updated = 0;
  let created = 0;
  const warnings: string[] = [];
  // Spoolman-NG's own export writes every range column, null or empty when unset, so one
  // filament carrying the keys marks the whole file. An API-shaped NG file omits null fields and
  // carries no marker when no filament has a range.
  const ranges = spools.some((spool) => hasTempRanges(spool.filament));
  const filamentUses = new Map<unknown, number>();
  const vendorUses = new Map<unknown, number>();
  const vendorsByName = new Map<string, Record<string, unknown>>();
  let nextNew = -1;
  for (const spool of spools) {
    const filamentId = spool.filament["id"];
    const vendorId = spool.filament.vendor?.["id"];
    filamentUses.set(filamentId, (filamentUses.get(filamentId) ?? 0) + 1);
    const vendorName = spool.filament.vendor?.["name"];
    if (
      spool.filament.vendor &&
      typeof vendorName === "string" &&
      !vendorsByName.has(norm(vendorName))
    )
      vendorsByName.set(norm(vendorName), spool.filament.vendor);
    if (vendorId !== undefined) vendorUses.set(vendorId, (vendorUses.get(vendorId) ?? 0) + 1);
    for (const id of [spool["id"], filamentId, vendorId])
      if (typeof id === "number") nextNew = Math.min(nextNew, id - 1);
  }

  for (const change of changes) {
    if (change.source !== "spoolman") continue;
    let target: Spool;
    if (change.kind === "update") {
      const existing = byId.get(change.spool.sourceId);
      if (!existing)
        throw new Error(
          `Spoolman spool ${change.spool.sourceId} is missing. Reload the inventory and try again.`,
        );
      target = existing;
      const priorTare =
        target["spool_weight"] ??
        target.filament["spool_weight"] ??
        target.filament.vendor?.["empty_spool_weight"];
      // A file must not contain different filament definitions under one shared ID.
      const oldFilamentId = target.filament["id"];
      if (
        (filamentUses.get(oldFilamentId) ?? 0) > 1 &&
        change.changes.some(
          (item) =>
            FILAMENT_FIELDS.has(item.field) &&
            !(item.field === "diameter" && hasDiameterOverride(target)),
        )
      ) {
        filamentUses.set(oldFilamentId, (filamentUses.get(oldFilamentId) ?? 1) - 1);
        target.filament["id"] = nextNew--;
        if (Object.hasOwn(target, "filament_id")) target["filament_id"] = target.filament["id"];
      }
      const oldVendorId = target.filament.vendor?.["id"];
      const vendorChange = change.changes.find((item) => item.field === "vendor");
      // A vendor renamed to one the file already has joins that vendor, not a second entry.
      const sharedVendor =
        typeof vendorChange?.to === "string" ? vendorsByName.get(norm(vendorChange.to)) : undefined;
      if (sharedVendor && sharedVendor["id"] !== oldVendorId) {
        if (target.filament.vendor)
          vendorUses.set(oldVendorId, (vendorUses.get(oldVendorId) ?? 1) - 1);
        vendorUses.set(sharedVendor["id"], (vendorUses.get(sharedVendor["id"]) ?? 0) + 1);
        target.filament.vendor = structuredClone(sharedVendor);
        if (Object.hasOwn(target.filament, "vendor_id"))
          target.filament["vendor_id"] = sharedVendor["id"];
      } else {
        if (
          target.filament.vendor &&
          (vendorUses.get(oldVendorId) ?? 0) > 1 &&
          vendorChange?.to != null
        ) {
          vendorUses.set(oldVendorId, (vendorUses.get(oldVendorId) ?? 1) - 1);
          target.filament.vendor["id"] = nextNew--;
          if (Object.hasOwn(target.filament, "vendor_id"))
            target.filament["vendor_id"] = target.filament.vendor["id"];
        }
        if (!target.filament.vendor && vendorChange && vendorChange.to != null)
          target.filament.vendor = { id: nextNew--, name: vendorChange.to };
      }
      for (const { field, to } of change.changes)
        if (!(field === "vendor" && sharedVendor)) setField(target, field, to);
      const nextTare =
        target["spool_weight"] ??
        target.filament["spool_weight"] ??
        target.filament.vendor?.["empty_spool_weight"];
      if (
        vendorChange &&
        priorTare != null &&
        priorTare !== nextTare &&
        !change.changes.some(({ field }) => field === "emptySpoolWeight")
      )
        target["spool_weight"] = priorTare;
      // Keep the lookup to vendors still in the file: drop a name nobody uses any more.
      if ((vendorUses.get(oldVendorId) ?? 0) <= 0 || target.filament.vendor?.["id"] === oldVendorId)
        for (const [key, entry] of vendorsByName)
          if (entry["id"] === oldVendorId) vendorsByName.delete(key);
      const renamed = target.filament.vendor?.["name"];
      if (typeof renamed === "string") vendorsByName.set(norm(renamed), target.filament.vendor!);
      setTemperatures(target, change.changes, ranges);
      if (
        change.changes.some((item) => item.field === "initialWeight") &&
        !change.changes.some((item) => item.field === "remainingWeight")
      )
        target["remaining_weight"] = change.spool.remainingWeight;
      const inherited: Partial<Record<ComparableField, unknown>> = {
        initialWeight: target.filament["weight"],
        emptySpoolWeight:
          target.filament["spool_weight"] ?? target.filament.vendor?.["empty_spool_weight"],
        price: target.filament["price"],
      };
      const labels = {
        initialWeight: "initial weight",
        emptySpoolWeight: "empty spool weight",
        price: "price",
      };
      for (const item of change.changes) {
        if (item.to === null && inherited[item.field] != null) {
          const field = item.field as keyof typeof labels;
          warnings.push(
            `Spoolman ${change.spool.sourceId}: cleared ${labels[field]} will inherit ${String(inherited[field])} from the filament or vendor; Spoolman cannot keep this value unknown while an inherited value exists.`,
          );
        }
      }
      updated++;
    } else {
      target = newSpool(nextNew--, change.values, ranges);
      spools.push(target);
      created++;
    }
    const temps =
      change.kind === "create"
        ? change.values
        : {
            ...change.spool,
            ...Object.fromEntries(change.changes.map((item) => [item.field, item.to])),
          };
    if (!ranges && !hasTempRanges(target.filament) && hasRange(temps))
      warnings.push(
        `Spoolman ${change.kind === "create" ? "new spool" : change.spool.sourceId}: the temperature range was written as a single temperature, because this file does not show whether it comes from Spoolman-NG (the only Spoolman that stores ranges). Export from Spoolman-NG (Settings → Export) or use the API connection to keep the range.`,
      );
    const links = change.kind === "create" ? { ...change.groupIds, ...change.links } : change.links;
    const { spoolstockShortId } = links;
    target.extra = {
      ...target.extra,
      ...encodeExtras(linkExtras(links)),
    };
    if (spoolstockShortId && !target["lot_nr"])
      target["lot_nr"] = spoolstockLotNr(spoolstockShortId);
    const changingWeights =
      change.kind === "create" ||
      change.changes.some(
        (item) => item.field === "initialWeight" || item.field === "remainingWeight",
      );
    const initial = target["initial_weight"] || target.filament["weight"];
    const remaining = target["remaining_weight"];
    if (changingWeights) {
      if (
        [initial, remaining].some(
          (value) => typeof value === "number" && (!Number.isFinite(value) || value < 0),
        )
      )
        throw new Error(
          "Spoolman weights must be non-negative numbers. Resolve the weights before exporting.",
        );
      if (typeof initial === "number" && typeof remaining === "number" && remaining > initial)
        throw new Error(
          "Spoolman remaining weight cannot exceed initial weight. Resolve the weights before exporting.",
        );
    }
    // Reconcile after all fields, independent of the resolution's property order.
    if (typeof initial === "number" && typeof remaining === "number") {
      target["used_weight"] = Math.max(0, initial - remaining);
    }
  }
  return {
    json: `${JSON.stringify(spools, null, 2)}\n`,
    updated,
    created,
    total: spools.length,
    warnings,
  };
}
