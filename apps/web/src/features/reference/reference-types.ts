import type {
  AcceptedReference,
  ReferenceCacheEntry,
  ReferenceCacheMeta,
  ReferenceFilament,
  ReferenceFilter,
  ReferenceProviderId,
  ReferenceSettings,
  ReferenceSnapshot,
  ReferenceSummary,
} from "@spoolsync/core/core/reference";

/** Storage the controller reads and writes; the browser supplies localStorage and sessionStorage. */
export interface ReferenceStore {
  loadSettings(): ReferenceSettings;
  saveSettings(settings: ReferenceSettings): void;
  loadAccepted(): AcceptedReference[];
  saveAccepted(accepted: readonly AcceptedReference[]): void;
  loadChoices(): Map<string, string>;
  saveChoices(choices: ReadonlyMap<string, string>): void;
  /** Spools ruled out ("none of these"), remembered across visits. */
  loadRuledOut(): string[];
  saveRuledOut(keys: readonly string[]): void;
  /** What is kept, without the records (small, so it can be read at once). */
  loadCache(): Record<string, ReferenceCacheMeta>;
  /** The kept records of one provider; `null` when none are kept or they cannot be read. */
  loadCatalog(
    providerId: string,
    expected?: ReferenceCacheMeta,
  ): Promise<ReferenceFilament[] | null>;
  /** Keeps a catalog; `false` when it could not be stored (the page still works from memory). */
  saveCache(entry: ReferenceCacheEntry): Promise<boolean>;
  /** Marks the kept catalog as confirmed current at `fetchedAt`, without rewriting its records. */
  touchCache(providerId: string, fetchedAt: number, expected?: ReferenceCacheMeta): void;
  clearCache(providerId?: string): Promise<void>;
}

/** The catalog built into the site at deploy time (see `tools/reference-snapshot.ts`). */
export interface ReferenceSnapshots {
  /** `null` when the site has no snapshot for the provider or it cannot be read. */
  load(providerId: ReferenceProviderId, signal?: AbortSignal): Promise<ReferenceSnapshot | null>;
}

export type ProposalStatus = "pending" | "accepted" | "rejected";

export const FILTERS: ReadonlyArray<readonly [ReferenceFilter, string]> = [
  ["all", "Everything to review"],
  ["missing", "Missing data"],
  ["differs", "Differs"],
  ["color", "Color check"],
  ["ambiguous", "Needs a choice"],
  ["unmatched", "No match"],
];

/** Where the catalog in use came from, and the credit line that goes with it. */
export interface CatalogInfo {
  providerId: ReferenceProviderId;
  providerLabel: string;
  attribution: string;
  license: string | null;
  /** The file name, or the endpoint's host. */
  name: string;
  /**
   * - `file`: a file you loaded.
   * - `fetch`: downloaded from the service just now.
   * - `cache`: the copy this browser kept.
   * - `snapshot`: the copy built into the site, so the service was not contacted for the catalog.
   */
  origin: "file" | "fetch" | "cache" | "snapshot";
  records: number;
  usable: number;
  skipped: number;
  warnings: string[];
  /** Milliseconds since the epoch the data was fetched or last confirmed current. */
  loadedAt: number;
  /** Something to tell the person about how the data was obtained, or `null`. */
  note: string | null;
}

export type FetchOutcome =
  | { kind: "ok"; info: CatalogInfo }
  | { kind: "stale" }
  | { kind: "invalid"; errors: string[] }
  | { kind: "error"; message: string; cancelled: boolean };

export interface ReferenceCounts extends ReferenceSummary {
  accepted: number;
  rejected: number;
  /** Proposals nobody has decided that a service could take. */
  pending: number;
  notApplicable: number;
  /** Spools still waiting for a choice among several records. */
  needChoice: number;
  /** Spools whose reference matches on every field they share. */
  inSync: number;
}
