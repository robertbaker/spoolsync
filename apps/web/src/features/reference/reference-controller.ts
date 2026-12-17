import { strictValuesEqual } from "@spoolsync/core/core/compare";
import { allSpools, type LoadResult, type SourceId } from "@spoolsync/core/core/model";
import {
  DEFAULT_TTL_HOURS,
  NO_REFERENCE,
  ReferenceCatalog,
  acceptedReferences,
  analyzeReference,
  buildFetchConfig,
  isFresh,
  isNotable,
  needsChoice,
  parseReferenceFile,
  passesReferenceFilter,
  ttlMs,
  type AcceptedReference,
  type FetchProgress,
  type ProviderSettings,
  type ReferenceAnalysis,
  type ReferenceCacheMeta,
  type ReferenceFilament,
  type ReferenceFilter,
  type ReferenceIO,
  type ReferenceItem,
  type ReferencePolicy,
  type ReferenceProposal,
  type ReferenceProviderId,
  type ReferenceSettings,
} from "@spoolsync/core/core/reference";

import {
  fetchProviderCatalog,
  keyFor,
  type ProviderFetchHost,
  type ProviderFetchOptions,
} from "./reference-provider-fetch";
import {
  FILTERS,
  type CatalogInfo,
  type FetchOutcome,
  type ProposalStatus,
  type ReferenceCounts,
  type ReferenceSnapshots,
  type ReferenceStore,
} from "./reference-types";

// Public entry point: callers import these types and values from here.
export { FILTERS };
export type {
  CatalogInfo,
  FetchOutcome,
  ProposalStatus,
  ReferenceCounts,
  ReferenceSnapshots,
  ReferenceStore,
};

const MAX_UNDO = 50;

interface Checkpoint {
  label: string;
  accepted: Set<string>;
  rejected: Set<string>;
  choices: Map<string, string>;
}

const EMPTY: ReferenceAnalysis = {
  items: [],
  proposals: [],
  summary: {
    spools: 0,
    matched: 0,
    ambiguous: 0,
    suggested: 0,
    unmatched: 0,
    withMissing: 0,
    withDifferences: 0,
    colorMismatches: 0,
    colorClose: 0,
    proposals: 0,
    safe: 0,
    review: 0,
    applicable: 0,
  },
};

/**
 * Holds the state of the "Reference data" panel: the catalog in use, what it says about each loaded
 * spool, and which proposed changes the person accepted or rejected. It owns no DOM and never
 * changes an inventory; accepted proposals are saved for the Sync page to plan, each with the value
 * it was made for, so one that no longer matches the loaded data is dropped instead of being
 * applied to something it was not made for.
 *
 * Loading a catalog, from a file or the network, is guarded by a request revision: a newer load (or
 * `cancel()`) makes every older response stale, and a stale response is discarded without touching
 * state.
 */
export class ReferenceController {
  settings: ReferenceSettings;
  catalog: ReferenceCatalog | null = null;
  info: CatalogInfo | null = null;
  analysis: ReferenceAnalysis = EMPTY;
  filter: ReferenceFilter = "all";
  /** Saved choices dropped at the last refresh because the data changed. */
  dropped = 0;
  /** Progress of a fetch in flight, or `null`. */
  progress: FetchProgress | null = null;
  private revision = 0;
  private abort: AbortController | null = null;
  private held: AcceptedReference[] = [];
  private stored: AcceptedReference[];
  private accepted = new Set<string>();
  private rejected = new Set<string>();
  private choices: Map<string, string>;
  private undoStack: Checkpoint[] = [];
  private restored = false;
  private readonly results: ReadonlyMap<SourceId, LoadResult>;
  private readonly store: ReferenceStore;
  private readonly io: ReferenceIO;
  private readonly snapshots: ReferenceSnapshots | null;

  constructor(
    results: ReadonlyMap<SourceId, LoadResult>,
    store: ReferenceStore,
    io: ReferenceIO,
    snapshots: ReferenceSnapshots | null = null,
  ) {
    this.results = results;
    this.store = store;
    this.io = io;
    this.snapshots = snapshots;
    this.settings = store.loadSettings();
    this.stored = store.loadAccepted();
    this.choices = store.loadChoices();
    // A ruled-out spool stays ruled out in later visits, unless this tab has chosen something else.
    for (const key of store.loadRuledOut())
      if (!this.choices.has(key)) this.choices.set(key, NO_REFERENCE);
  }

  get policy(): ReferencePolicy {
    return this.settings.policy;
  }

  /** Whether a fetch is running. */
  get busy(): boolean {
    return this.abort !== null;
  }

  private spools() {
    return allSpools(this.results.values());
  }

  private analyze(): void {
    const spools = this.spools();
    this.analysis =
      this.catalog && spools.length
        ? analyzeReference(spools, this.catalog, {
            policy: this.policy,
            choices: this.choices,
          })
        : EMPTY;
  }

  /**
   * Re-analyses what is loaded and reconciles earlier choices with the result. Call it whenever the
   * inventories, the catalog, or the policy change.
   */
  refresh(): void {
    const earlier: AcceptedReference[] = this.restored
      ? [...acceptedReferences(this.analysis.proposals, this.accepted), ...this.held]
      : [...this.stored, ...this.held];
    this.restored = true;
    this.analyze();

    // A saved pick of a record only means something while the spool and that candidate remain.
    const loadedSources = new Set<SourceId>(this.results.keys());
    const byKey = new Map(this.analysis.items.map((item) => [item.spoolKey, item] as const));
    let pruned = false;
    /* eslint-disable-next-line unicorn/no-useless-spread */
    for (const [key, referenceId] of [...this.choices]) {
      const source = key.split(":")[0] as SourceId;
      if (!loadedSources.has(source) || !this.catalog) continue;
      const item = byKey.get(key);
      const stale =
        !item ||
        (referenceId !== NO_REFERENCE &&
          !item.match.candidates.some((candidate) => candidate.reference.id === referenceId));
      if (stale) {
        this.choices.delete(key);
        pruned = true;
      }
    }
    if (pruned) {
      this.analyze();
      this.persistChoices();
    }

    const byId = new Map(this.analysis.proposals.map((proposal) => [proposal.id, proposal]));
    const active = new Set<string>();
    const held: AcceptedReference[] = [];
    let dropped = 0;
    for (const entry of earlier) {
      const source = entry.spoolKey.split(":")[0] as SourceId;
      // Without a catalog nothing can be checked, and a service that is not loaded cannot be
      // judged either: keep the choice for when it can.
      if (!this.catalog || !loadedSources.has(source)) {
        held.push(entry);
        continue;
      }
      const proposal = byId.get(`${entry.spoolKey}#${entry.field}`);
      if (
        proposal?.applicable &&
        proposal.referenceId === entry.referenceId &&
        proposal.providerId === entry.providerId &&
        strictValuesEqual(proposal.before, entry.before) &&
        strictValuesEqual(proposal.after, entry.after)
      )
        active.add(proposal.id);
      else dropped += 1;
    }
    this.accepted = active;
    this.rejected = new Set([...this.rejected].filter((id) => byId.has(id) && !active.has(id)));
    this.held = held;
    this.dropped = dropped;
    this.stored = [];
    this.persist();
  }

  private persist(): void {
    this.store.saveAccepted([...this.acceptedEntries(), ...this.held]);
  }

  /** Accepted changes as the Sync page plans them. */
  acceptedEntries(): AcceptedReference[] {
    return acceptedReferences(this.analysis.proposals, this.accepted);
  }

  /** Accepted changes kept for services or catalogs that are not loaded right now. */
  heldCount(): number {
    return this.held.length;
  }

  status(proposal: ReferenceProposal): ProposalStatus {
    if (this.accepted.has(proposal.id)) return "accepted";
    return this.rejected.has(proposal.id) ? "rejected" : "pending";
  }

  // ---- Catalog loading ----------------------------------------------------------------------

  private setCatalog(filaments: readonly ReferenceFilament[], info: CatalogInfo): void {
    this.catalog = new ReferenceCatalog(filaments);
    this.info = info;
    // A different catalog is a different set of records; earlier picks and accepted changes are
    // re-checked against it in `refresh`, which drops what no longer fits.
    this.refresh();
  }

  /** Newer loads make older ones stale. */
  private begin(): { revision: number; signal: AbortSignal } {
    this.abort?.abort();
    this.revision += 1;
    this.abort = new AbortController();
    return { revision: this.revision, signal: this.abort.signal };
  }

  /** Stops a fetch in flight; its response, if one still arrives, is ignored. */
  cancel(): void {
    this.revision += 1;
    this.abort?.abort();
    this.abort = null;
    this.progress = null;
  }

  /** Starts the revision before reading the file so late completions cannot replace a catalog. */
  async loadFileFrom(name: string, read: () => Promise<string>): Promise<CatalogInfo | null> {
    this.cancel();
    const revision = this.revision;
    let text: string;
    try {
      text = await read();
    } catch (error) {
      if (revision !== this.revision) return null;
      throw error;
    }
    return revision === this.revision ? this.loadFile(name, text) : null;
  }

  /** Reads a reference file. Throws with a plain message when the file is unusable. */
  loadFile(name: string, text: string): CatalogInfo {
    this.cancel();
    const parsed = parseReferenceFile(name, text);
    const info: CatalogInfo = {
      providerId: "file",
      providerLabel: "Reference file",
      attribution: parsed.attribution,
      license: parsed.license,
      name,
      origin: "file",
      records: parsed.records,
      usable: parsed.filaments.length,
      skipped: parsed.skipped,
      warnings: parsed.warnings,
      loadedAt: this.io.now(),
      note: null,
    };
    this.setCatalog(parsed.filaments, info);
    return info;
  }

  /** The catalog in use is dropped; earlier accepted changes are held until one is loaded again. */
  unload(): void {
    this.cancel();
    this.catalog = null;
    this.info = null;
    this.refresh();
  }

  /** The fresh cached catalog for a provider's current settings, if there is one. */
  cached(providerId: ReferenceProviderId): ReferenceCacheMeta | null {
    const settings = this.settings.providers[providerId];
    const built = buildFetchConfig(providerId, settings);
    if (!built.ok) return null;
    const entry = this.store.loadCache()[providerId];
    if (!entry || entry.key !== keyFor(built.config)) return null;
    const current = { ...entry, ttlMs: ttlMs(settings?.ttlHours ?? DEFAULT_TTL_HOURS) };
    return isFresh(current, this.io.now()) ? current : null;
  }

  /**
   * Gets a provider's catalog, from the kept copy, the site snapshot or the service; see
   * `fetchProviderCatalog`.
   */
  fetchProvider(
    providerId: ReferenceProviderId,
    options: ProviderFetchOptions = {},
  ): Promise<FetchOutcome> {
    return fetchProviderCatalog(this.fetchHost(), providerId, options);
  }

  private fetchHost(): ProviderFetchHost {
    return {
      store: this.store,
      io: this.io,
      snapshots: this.snapshots,
      settings: this.settings,
      begin: () => this.begin(),
      isCurrent: (revision) => revision === this.revision,
      setProgress: (progress) => {
        this.progress = progress;
      },
      setCatalog: (filaments, info) => this.setCatalog(filaments, info),
      finish: (revision) => {
        if (revision !== this.revision) return;
        this.abort = null;
        this.progress = null;
      },
    };
  }

  // ---- Settings -----------------------------------------------------------------------------

  private saveSettings(): void {
    this.store.saveSettings(this.settings);
  }

  setProvider(providerId: ReferenceProviderId): void {
    if (providerId === this.settings.providerId) return;
    this.cancel();
    this.settings = { ...this.settings, providerId };
    this.saveSettings();
  }

  saveProviderSettings(providerId: ReferenceProviderId, provider: ProviderSettings): void {
    this.settings = {
      ...this.settings,
      providers: { ...this.settings.providers, [providerId]: provider },
    };
    this.saveSettings();
  }

  /** Changes which fields may be touched and which may overwrite; proposals are recomputed. */
  setPolicy(policy: ReferencePolicy): void {
    this.settings = { ...this.settings, policy };
    this.saveSettings();
    this.refresh();
  }

  setFilter(filter: ReferenceFilter): void {
    this.filter = filter;
  }

  // ---- What to show -------------------------------------------------------------------------

  visible(): ReferenceItem[] {
    return this.analysis.items.filter((item) => passesReferenceFilter(item, this.filter));
  }

  counts(): ReferenceCounts {
    const proposals = this.analysis.proposals;
    return {
      ...this.analysis.summary,
      accepted: this.accepted.size,
      rejected: this.rejected.size,
      pending: proposals.filter((p) => p.applicable && this.status(p) === "pending").length,
      notApplicable: proposals.filter((p) => !p.applicable).length,
      needChoice: this.analysis.items.filter(needsChoice).length,
      inSync: this.analysis.items.filter((item) => item.selected && !isNotable(item)).length,
    };
  }

  /** Number of spools per filter, so the chips can show what each would list. */
  filterCounts(): Record<ReferenceFilter, number> {
    const out = {} as Record<ReferenceFilter, number>;
    for (const [filter] of FILTERS)
      out[filter] = this.analysis.items.filter((item) =>
        passesReferenceFilter(item, filter),
      ).length;
    return out;
  }

  // ---- Choices ------------------------------------------------------------------------------

  private checkpoint(label: string): void {
    this.undoStack.push({
      label,
      accepted: new Set(this.accepted),
      rejected: new Set(this.rejected),
      choices: new Map(this.choices),
    });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  undo(): string | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.accepted = entry.accepted;
    this.rejected = entry.rejected;
    this.choices = entry.choices;
    this.analyze();
    this.persistChoices();
    this.persist();
    return entry.label;
  }

  private decide(ids: Iterable<string>, status: ProposalStatus, label: string): number {
    const known = new Map(this.analysis.proposals.map((proposal) => [proposal.id, proposal]));
    const wanted = [...new Set(ids)]
      .filter((id) => known.has(id))
      // A change the service cannot take is never accepted; rejecting it is allowed.
      .filter((id) => status !== "accepted" || known.get(id)!.applicable);
    const changed = wanted.filter((id) => {
      const current = this.accepted.has(id)
        ? "accepted"
        : this.rejected.has(id)
          ? "rejected"
          : "pending";
      return current !== status;
    });
    if (!changed.length) return 0;
    this.checkpoint(label);
    for (const id of changed) {
      this.accepted.delete(id);
      this.rejected.delete(id);
      if (status === "accepted") this.accepted.add(id);
      if (status === "rejected") this.rejected.add(id);
    }
    this.persist();
    return changed.length;
  }

  accept(ids: Iterable<string>): number {
    return this.decide(ids, "accepted", "accepting reference data");
  }

  reject(ids: Iterable<string>): number {
    return this.decide(ids, "rejected", "rejecting reference data");
  }

  reset(ids: Iterable<string>): number {
    return this.decide(ids, "pending", "clearing choices");
  }

  private visibleProposals(kind: ReferenceProposal["kind"]): ReferenceProposal[] {
    return this.visible()
      .flatMap((item) => item.proposals)
      .filter(
        (proposal) =>
          proposal.kind === kind && proposal.applicable && this.status(proposal) === "pending",
      );
  }

  /** Accepts every undecided fill in view: a missing value the reference supplies. */
  fillAllMissing(): number {
    const ids = this.visibleProposals("fill").map((p) => p.id);
    return this.decide(ids, "accepted", `filling ${ids.length} missing values`);
  }

  /** Accepts every undecided overwrite in view, for the fields chosen to allow overwriting. */
  overwriteSelected(): number {
    const ids = this.visibleProposals("overwrite").map((p) => p.id);
    return this.decide(ids, "accepted", `overwriting ${ids.length} values`);
  }

  clearChoices(): number {
    const ids = [...this.accepted, ...this.rejected];
    return this.decide(ids, "pending", "clearing all choices");
  }

  /**
   * Picks which reference record a spool is tied to (or `NO_REFERENCE` for none). Accepted changes
   * that were made from a different record are dropped.
   */
  chooseReference(spoolKey: string, referenceId: string): boolean {
    const item = this.analysis.items.find((candidate) => candidate.spoolKey === spoolKey);
    if (!item) return false;
    if (
      referenceId !== NO_REFERENCE &&
      !item.match.candidates.some((candidate) => candidate.reference.id === referenceId)
    )
      return false;
    if (this.choices.get(spoolKey) === referenceId) return false;
    this.checkpoint(referenceId === NO_REFERENCE ? "choosing no match" : "choosing a reference");
    this.choices.set(spoolKey, referenceId);
    this.afterChoiceChange();
    return true;
  }

  /** Goes back to the matcher's own answer for the spool. */
  clearReference(spoolKey: string): boolean {
    if (!this.choices.has(spoolKey)) return false;
    this.checkpoint("clearing a choice");
    this.choices.delete(spoolKey);
    this.afterChoiceChange();
    return true;
  }

  /** Saves the choices for this tab, and which spools were ruled out for later visits. */
  private persistChoices(): void {
    this.store.saveChoices(this.choices);
    this.store.saveRuledOut(
      [...this.choices].filter(([, id]) => id === NO_REFERENCE).map(([key]) => key),
    );
  }

  private afterChoiceChange(): void {
    this.persistChoices();
    // What each accepted change was made from, read before the proposals are recomputed.
    const previous = new Map<string, AcceptedReference>(
      this.acceptedEntries().map((entry) => [`${entry.spoolKey}#${entry.field}`, entry]),
    );
    this.analyze();
    const byId = new Map(this.analysis.proposals.map((proposal) => [proposal.id, proposal]));
    const stillValid = (id: string, entry?: AcceptedReference) => {
      const proposal = byId.get(id);
      return Boolean(
        proposal &&
        (!entry ||
          (proposal.referenceId === entry.referenceId &&
            strictValuesEqual(proposal.after, entry.after))),
      );
    };
    this.accepted = new Set([...this.accepted].filter((id) => stillValid(id, previous.get(id))));
    this.rejected = new Set([...this.rejected].filter((id) => byId.has(id)));
    this.persist();
  }

  /** The reference record a spool is tied to right now, if any. */
  selectedFor(spoolKey: string): ReferenceItem["selected"] {
    return this.analysis.items.find((item) => item.spoolKey === spoolKey)?.selected ?? null;
  }
}
