// Public reference-data API (Open Filament Database, FilamentColors, or any catalog loaded from a
// file). Internal modules import their direct dependencies.
export {
  DEFAULT_REFERENCE_FIELDS,
  DEFAULT_REFERENCE_POLICY,
  REFERENCE_FIELDS,
  type ColorCheck,
  type ColorVerdict,
  type FieldDiff,
  type FieldDiffStatus,
  type MatchableSpool,
  type NameHexCheck,
  type Plausibility,
  type ReferenceCandidate,
  type ReferenceConfidence,
  type ReferenceField,
  type ReferenceFilament,
  type ReferenceItem,
  type ReferenceMatch,
  type ReferenceMatchStatus,
  type ReferencePolicy,
  type ReferenceProposal,
  type ReferenceSummary,
} from "./reference/types";
export {
  REFERENCE_FILTERS,
  hasColorFlag,
  isNotable,
  passesReferenceFilter,
  type ReferenceFilter,
} from "./reference/review-filter";
export {
  DELTA_E_CLOSE,
  DELTA_E_MATCH,
  classifyDeltaE,
  compareColorLists,
  familiesInName,
  nameHexPlausibility,
} from "./reference/color-check";
export {
  AMBIGUOUS_GAP,
  MATCH_MIN,
  MAX_CANDIDATES,
  ReferenceCatalog,
  SUGGEST_MIN,
  nameTokens,
  tokenSimilarity,
  type CatalogOptions,
  type CatalogQuery,
} from "./reference/catalog";
export {
  NO_REFERENCE,
  acceptedReferences,
  analyzeReference,
  diffSpool,
  hasColorProblem,
  mergeRecordEdits,
  needsChoice,
  referenceEditsFromAccepted,
  referenceValue,
  safeReferenceProposals,
  summarizeReference,
  type AcceptedReference,
  type AnalyzeOptions,
  type ReferenceAnalysis,
} from "./reference/analyze";
export {
  OPENPRINTTAG_REPOSITORY,
  flattenOpenPrintTag,
  type OpenPrintTagDocument,
  type OpenPrintTagRecord,
} from "./reference/openprinttag";
export { OFD_BULK_URL, flattenOpenFilamentDatabase, type OfdRecord } from "./reference/ofd";
export {
  GENERIC_FIELD_ALIASES,
  FILAMENTCOLORS_MAPPING,
  GENERIC_MAPPING,
  OFD_MAPPING,
  OPENPRINTTAG_MAPPING,
  REFERENCE_KEYS,
  REFERENCE_PRESETS,
  fieldKey,
  mappingOverrides,
  parseMapping,
  parsePath,
  readPath,
  recordsOf,
  type MappingResult,
  type ReferenceKey,
  type ReferenceMapping,
  type ReferencePreset,
} from "./reference/mapping";
export { contentId } from "./reference/content-id";
export {
  hexFromCell,
  normalizeReferenceRecord,
  normalizeReferenceRecords,
  parseTemperatureRange,
  type NormalizedBatch,
  type RecordContext,
} from "./reference/normalize";
export {
  MAX_REFERENCE_CHARS,
  MAX_REFERENCE_RECORDS,
  parseReferenceFile,
  type ParsedReferenceFile,
  type ReferenceFileOptions,
} from "./reference/file";
export {
  PROVIDERS,
  REMOTE_PROVIDERS,
  isProviderId,
  providerById,
  type ProviderStatus,
  type ReferenceFreshness,
  type ReferenceProvider,
  type ReferenceProviderDefaults,
  type ReferenceProviderId,
  type ReferenceProviderInfo,
} from "./reference/providers";
export {
  CORS_HELP,
  FETCH_LIMITS,
  ReferenceFetchError,
  checkEndpointUrl,
  fetchReferenceCatalog,
  retryAfterMs,
  type FetchErrorKind,
  type FetchOptions,
  type FetchProgress,
  type FetchedCatalog,
  type Pagination,
  type ReferenceFetchConfig,
  type ReferenceIO,
  type ReferenceResponse,
  type UrlCheck,
} from "./reference/fetch";
export {
  DEFAULT_TTL_HOURS,
  MAX_CACHED_FILAMENTS,
  MAX_TTL_HOURS,
  cacheKey,
  isFresh,
  sanitizeFilament,
  sanitizeFilaments,
  sanitizeReferenceCacheMeta,
  ttlMs,
  type ReferenceCacheEntry,
  type ReferenceCacheMeta,
} from "./reference/cache";
export { probeFreshness } from "./reference/freshness";
export { REFERENCE_CSV_COLUMNS, referenceCsv } from "./reference/report-csv";
export {
  SNAPSHOT_VERSION,
  decodeSnapshot,
  encodeSnapshot,
  snapshotPath,
  type ReferenceSnapshot,
} from "./reference/snapshot";
export {
  DEFAULT_PROVIDER_SETTINGS,
  DEFAULT_REFERENCE_SETTINGS,
  MAX_ACCEPTED_REFERENCES,
  buildFetchConfig,
  sanitizeAcceptedReferences,
  sanitizePagination,
  defaultProviderSettings,
  sanitizeReferenceChoices,
  sanitizeReferencePolicy,
  sanitizeReferenceSettings,
  type FetchConfigResult,
  type ProviderSettings,
  type ReferenceSettings,
} from "./reference/settings";
export { ColorIndex, type NearestColor, type NearestColorOptions } from "./reference/color-search";
export {
  correctionRecords,
  correctionReport,
  type CorrectionPoint,
  type CorrectionRecord,
  type CorrectionReport,
} from "./reference/correction-report";
