import type {
  CommonSpool,
  ComparableField,
  CrossIds,
  FieldChange,
  FieldValue,
  SourceId,
  WritableSourceId,
} from "../model";
export type { FieldChange, FieldValue } from "../model";

export interface FieldOption {
  value: FieldValue;
  sources: SourceId[];
}

export interface FieldComparison {
  field: ComparableField;
  /** Fill: only some sources have a value and they agree. conflict: sources disagree. */
  kind: "fill" | "conflict";
  options: FieldOption[];
  /** Sources in the group that store this field but have no value. */
  blank: SourceId[];
}

/** What the user decided for one group. */
export interface GroupResolution {
  /** The value to use for each field the user resolved. Fields left out are not changed. */
  values: Partial<Record<ComparableField, FieldValue>>;
  /** Loaded services that lack this spool and should get it. */
  createIn: WritableSourceId[];
  /**
   * What each service held for a chosen field when it was last checked, so a value chosen against
   * older data is not written over something that has changed since.
   */
  seen?: Partial<Record<ComparableField, Partial<Record<SourceId, FieldValue>>>>;
}

export type SpoolValues = { [K in ComparableField]: CommonSpool[K] };

export interface PlannedUpdate {
  kind: "update";
  source: WritableSourceId;
  groupId: string;
  spool: CommonSpool;
  changes: FieldChange[];
  /** Restore only while the service still holds the exact values in `changes[].from`. */
  requireUnchanged?: true;
  /** Cross-ids from the rest of the group to stamp on this record ({@link LINKABLE_IDS}). */
  links: CrossIds;
  /** Tags to add to the TigerTag record while preserving its existing tags. */
  tigertagTags?: readonly string[];
}

export interface PlannedCreate {
  kind: "create";
  source: WritableSourceId;
  groupId: string;
  values: SpoolValues;
  links: CrossIds;
  /**
   * Every id the group's existing records have, e.g. to name a new Spoolstock row after its
   * Spoolman spool.
   */
  groupIds: CrossIds;
  /** Optional non-comparable metadata from source records (e.g. tags, purchase URLs). */
  metadata?: {
    tags?: readonly string[];
    purchaseUrl?: string | null;
    /** A picture of the filament (http or https), for services that can show one. */
    imageUrl?: string;
    /** Recommended drying temperature in Celsius, 1 to 255. */
    dryingTemp?: number;
    /** Recommended drying time in hours, 1 to 255. */
    dryingTime?: number;
  };
}

export type PlannedChange = PlannedUpdate | PlannedCreate;
