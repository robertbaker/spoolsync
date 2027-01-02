import {
  DEFAULT_TTL_HOURS,
  ReferenceFetchError,
  buildFetchConfig,
  cacheKey,
  fetchReferenceCatalog,
  isFresh,
  mappingOverrides,
  probeFreshness,
  providerById,
  ttlMs,
  type FetchProgress,
  type ReferenceCacheMeta,
  type ReferenceFilament,
  type ReferenceIO,
  type ReferenceMapping,
  type ReferenceProviderId,
  type ReferenceSettings,
} from "@spoolsync/core/core/reference";

import type {
  CatalogInfo,
  FetchOutcome,
  ReferenceSnapshots,
  ReferenceStore,
} from "./reference-types";

/** Identifies the endpoint and mapping a catalog came from, so a changed setting misses the cache. */
export const keyFor = (config: {
  urlTemplate: string;
  mapping: ReferenceMapping;
  pagination: unknown;
}): string =>
  cacheKey({
    urlTemplate: config.urlTemplate,
    mapping: mappingOverrides(config.mapping),
    pagination: config.pagination,
  });

/** What a provider fetch needs from the controller that owns the request revision and the state. */
export interface ProviderFetchHost {
  readonly store: ReferenceStore;
  readonly io: ReferenceIO;
  readonly snapshots: ReferenceSnapshots | null;
  readonly settings: ReferenceSettings;
  /** Starts a new request; older ones become stale. */
  begin(): { revision: number; signal: AbortSignal };
  /** Whether `revision` is still the latest request. */
  isCurrent(revision: number): boolean;
  setProgress(progress: FetchProgress): void;
  setCatalog(filaments: readonly ReferenceFilament[], info: CatalogInfo): void;
  /** Releases the in-flight request if it is still the latest one. */
  finish(revision: number): void;
}

export interface ProviderFetchOptions {
  force?: boolean;
  /** Ask the service whether anything changed even if the copy in hand is still fresh. */
  check?: boolean;
  onProgress?: (progress: FetchProgress) => void;
}

/**
 * Gets a provider's catalog with as little traffic to the service as possible, newest data first:
 *
 * 1. A copy this browser kept, or the snapshot built into the site (whichever is newer), is used
 *    while it is fresh (the TTL, default 24 hours).
 * 2. Once stale, one small request asks the service whether anything changed; if not, the copy is
 *    kept and marked current. If the service cannot be reached the copy is used and the person is
 *    told.
 * 3. Only when the data changed, there is no copy, or `force` is set, is the catalog downloaded,
 *    and it is kept for next time.
 *
 * Snapshots and the freshness check apply to a provider's built-in address and mapping only. Only
 * the latest request is applied.
 */
export async function fetchProviderCatalog(
  host: ProviderFetchHost,
  providerId: ReferenceProviderId,
  options: ProviderFetchOptions = {},
): Promise<FetchOutcome> {
  const { store, io, snapshots } = host;
  const provider = providerById(providerId);
  const settings = host.settings.providers[providerId];
  const built = buildFetchConfig(providerId, settings);
  if (!provider || !built.ok)
    return {
      kind: "invalid",
      errors: built.ok ? ["Unknown provider."] : built.errors,
    };
  const key = keyFor(built.config);
  const urlHost = new URL(built.config.urlTemplate.replace(/\{(offset|page|limit)\}/g, "0")).host;
  const ttl = ttlMs(settings?.ttlHours ?? DEFAULT_TTL_HOURS);
  const dateOf = (at: number) => new Date(at).toLocaleDateString("en-GB");

  const { revision, signal } = host.begin();
  host.setProgress({ pages: 0, records: 0 });
  const superseded = () => !host.isCurrent(revision);
  const infoFor = (
    origin: CatalogInfo["origin"],
    meta: Pick<ReferenceCacheMeta, "attribution" | "license" | "fetchedAt">,
    usable: number,
    extra: Partial<CatalogInfo> = {},
  ): CatalogInfo => ({
    providerId,
    providerLabel: provider.info.label,
    attribution: meta.attribution,
    license: meta.license,
    name: urlHost,
    origin,
    records: usable,
    usable,
    skipped: 0,
    warnings: [],
    loadedAt: meta.fetchedAt,
    note: null,
    ...extra,
  });

  try {
    let base: {
      meta: ReferenceCacheMeta;
      filaments: ReferenceFilament[];
      from: "cache" | "snapshot";
    } | null = null;
    if (!options.force) {
      const meta = store.loadCache()[providerId];
      if (meta && meta.key === key) {
        const filaments = await store.loadCatalog(providerId, meta);
        if (superseded()) return { kind: "stale" };
        if (filaments) base = { meta, filaments, from: "cache" };
      }
    }
    if (built.builtIn && snapshots && (!options.force || provider.snapshotOnly)) {
      const snapshot = await snapshots.load(providerId, signal).catch(() => null);
      if (superseded()) return { kind: "stale" };
      if (
        snapshot &&
        (!snapshot.configKey || snapshot.configKey === cacheKey(built.config)) &&
        (!base ||
          snapshot.generatedAt > (base.meta.catalogAt ?? base.meta.fetchedAt) ||
          (provider.snapshotOnly &&
            base.meta.catalogAt === undefined &&
            snapshot.sourceToken !== base.meta.sourceToken))
      ) {
        base = {
          meta: {
            providerId,
            key,
            fetchedAt: snapshot.generatedAt,
            catalogAt: snapshot.generatedAt,
            ttlMs: ttl,
            attribution: snapshot.attribution,
            license: snapshot.license,
            sourceToken: snapshot.sourceToken,
            via: "snapshot",
            count: snapshot.filaments.length,
          },
          filaments: snapshot.filaments,
          from: "snapshot",
        };
      }
    }

    const use = async (
      copy: NonNullable<typeof base>,
      note: string | null,
      confirmedAt?: number,
    ): Promise<FetchOutcome> => {
      const meta = { ...copy.meta, fetchedAt: confirmedAt ?? copy.meta.fetchedAt };
      if (copy.from === "snapshot") {
        // Store the snapshot once, with the time from any freshness check it passed.
        await store.saveCache({ ...meta, filaments: copy.filaments });
        if (superseded()) return { kind: "stale" };
      } else if (confirmedAt !== undefined) {
        store.touchCache(providerId, confirmedAt, copy.meta);
      }
      const info = infoFor(copy.from, meta, copy.filaments.length, { note });
      host.setCatalog(copy.filaments, info);
      return { kind: "ok", info };
    };

    let token: string | null = null;
    const checkable = built.builtIn && provider.defaults?.freshness !== undefined;
    if (base) {
      const now = io.now();
      if (!options.check && isFresh({ fetchedAt: base.meta.fetchedAt, ttlMs: ttl }, now))
        return await use(base, null);
      if (checkable) {
        token = await probeFreshness(provider, io, signal);
        if (superseded()) return { kind: "stale" };
        if (token === null)
          return await use(
            base,
            `Could not check ${urlHost} for newer data, so the copy from ${dateOf(base.meta.fetchedAt)} is in use.`,
          );
        if (token === base.meta.sourceToken) {
          // The service says nothing changed: keep the copy and count it as current from now.
          return await use(base, "Checked: nothing has changed at the source.", now);
        }
      }
    } else if (checkable) {
      token = await probeFreshness(provider, io, signal);
      if (superseded()) return { kind: "stale" };
    }

    // A snapshot-only catalog has no address a browser can fetch.
    if (provider.snapshotOnly) {
      if (base)
        return await use(
          base,
          `The copy from ${dateOf(base.meta.fetchedAt)} is the newest this site has; newer data may exist at the source.`,
        );
      return {
        kind: "error",
        message: `${provider.info.label} is not built into this copy of the site. Convert it with tools/openprinttag-to-reference.ts and load the result as a reference file.`,
        cancelled: false,
      };
    }

    let fetched;
    try {
      fetched = await fetchReferenceCatalog(provider, built.config, io, {
        signal,
        onProgress: (progress) => {
          if (superseded()) return;
          host.setProgress(progress);
          options.onProgress?.(progress);
        },
      });
    } catch (error) {
      if (superseded()) return { kind: "stale" };
      const cancelled = error instanceof ReferenceFetchError && error.kind === "aborted";
      const message = error instanceof Error ? error.message : String(error);
      // A copy that is only out of date is better than nothing when the service is unreachable.
      if (base && !cancelled)
        return await use(
          base,
          `Could not reach ${urlHost} (${message}), so the copy from ${dateOf(base.meta.fetchedAt)} is in use.`,
        );
      return { kind: "error", message, cancelled };
    }
    if (superseded()) return { kind: "stale" };
    const info = infoFor(
      "fetch",
      {
        attribution: fetched.attribution,
        license: fetched.license,
        fetchedAt: fetched.fetchedAt,
      },
      fetched.filaments.length,
      {
        records: fetched.filaments.length + fetched.skipped,
        skipped: fetched.skipped,
        warnings: fetched.warnings,
      },
    );
    await store.saveCache({
      providerId,
      key,
      fetchedAt: fetched.fetchedAt,
      ttlMs: ttl,
      attribution: fetched.attribution,
      license: fetched.license,
      sourceToken: token,
      via: "fetch",
      filaments: fetched.filaments,
    });
    if (superseded()) return { kind: "stale" };
    host.setCatalog(fetched.filaments, info);
    return { kind: "ok", info };
  } finally {
    host.finish(revision);
  }
}
