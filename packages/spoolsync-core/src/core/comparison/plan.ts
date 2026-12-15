import { enrichedNote, enrichmentTags, missingTags } from "../../adapters/tigertag/enrichment";
import type { TigertagRaw } from "../../adapters/tigertag/schema";
import { recordKey } from "../matching/keys";
import type { SpoolGroup } from "../matching/types";
import {
  NATIVE_CROSS_ID,
  WRITABLE_SOURCE_IDS,
  type CommonSpool,
  type ComparableField,
  type CrossIds,
  type SourceId,
} from "../model";
import { applyEditToValues, editedField, type BulkEdit } from "./edits";
import { SOURCE_FIELDS } from "./fields";
import { defaultResolution, mergedValues, presentSources } from "./groups";
import { strictValuesEqual, type RecordEdits } from "./record-edits";
import type {
  FieldValue,
  FieldChange,
  GroupResolution,
  PlannedChange,
  PlannedCreate,
  SpoolValues,
} from "./types";
import { valuesEqual } from "./values";

const cloneFieldValue = (v: FieldValue): FieldValue => (Array.isArray(v) ? [...v] : v);

const BULK_EDIT_FIELDS = ["location", "comment", "remainingWeight"] as const;

/**
 * Chosen values with accepted cleanups applied. A value taken from a record whose field was cleaned
 * goes out in its cleaned form, to every service, whether it was chosen or filled automatically.
 */
function cleanedValues(
  group: SpoolGroup,
  values: GroupResolution["values"],
  recordEdits: RecordEdits,
): GroupResolution["values"] {
  const cleaned = { ...values };
  for (const key in values) {
    const field = key as ComparableField;
    for (const source of presentSources(group)) {
      const member = group.members[source]!;
      const edited = recordEdits.get(recordKey(member))?.[field];
      if (edited !== undefined && strictValuesEqual(member[field], values[field]!)) {
        cleaned[field] = edited;
        break;
      }
    }
  }
  return cleaned;
}

const sourceByCrossId = new Map<keyof CrossIds, SourceId>(
  Object.entries(NATIVE_CROSS_ID).map(([source, key]) => [key, source as SourceId]),
);

const crossIdKey = (source: SourceId, value: string | number) => `${source}:${value}`;

/** IDs claimed by records in more than one group are ambiguous and must not be propagated. */
function ambiguousCrossIds(groups: readonly SpoolGroup[]): ReadonlySet<string> {
  const claimGroups = new Map<string, Set<string>>();
  const claim = (identity: string, groupId: string) => {
    const ids = claimGroups.get(identity);
    if (ids) ids.add(groupId);
    else claimGroups.set(identity, new Set([groupId]));
  };
  for (const group of groups) {
    for (const [source, member] of Object.entries(group.members) as Array<
      [SourceId, CommonSpool]
    >) {
      claim(crossIdKey(source, member.sourceId), group.id);
      for (const [rawKey, value] of Object.entries(member.crossIds) as Array<
        [keyof CrossIds, string | number | undefined]
      >) {
        const target = sourceByCrossId.get(rawKey);
        if (!target || value === undefined || (typeof value !== "number" && !value)) continue;
        claim(crossIdKey(target, value), group.id);
      }
    }
  }
  return new Set([...claimGroups].flatMap(([identity, ids]) => (ids.size > 1 ? [identity] : [])));
}

function groupLinks(group: SpoolGroup, ambiguous: ReadonlySet<string>): CrossIds {
  const links: CrossIds = {};
  const claims = new Map<keyof CrossIds, Set<string | number>>();
  for (const member of Object.values(group.members)) {
    if (!member) continue;
    for (const [key, value] of Object.entries(member.crossIds) as Array<
      [keyof CrossIds, string | number | undefined]
    >) {
      if (value === undefined) continue;
      const target = sourceByCrossId.get(key);
      if (target && ambiguous.has(crossIdKey(target, value))) continue;
      const values = claims.get(key) ?? new Set<string | number>();
      values.add(value);
      claims.set(key, values);
    }
  }
  // Do not propagate an arbitrary foreign claim when records disagree.
  for (const [key, values] of claims) {
    if (values.size === 1) {
      for (const val of values) {
        (links as Record<string, unknown>)[key] = val;
        break;
      }
    }
  }
  // The loaded service owns its record's identity; foreign cross-IDs cannot override it.
  for (const source of presentSources(group)) {
    const member = group.members[source]!;
    if (source === "bambuddy" && member.crossIds.bambuddyId === undefined) continue;
    const id =
      source === "spoolman" || source === "bambuddy" ? Number(member.sourceId) : member.sourceId;
    if (typeof id === "number" && !Number.isFinite(id)) continue;
    if (ambiguous.has(crossIdKey(source, id))) continue;
    (links as Record<string, unknown>)[NATIVE_CROSS_ID[source]] = id;
  }
  return links;
}

/**
 * Cross-ids each service can hold for the others. Spoolman has extra fields for them; Spoolio has
 * `spoolmanId` and a batch number; TigerTag records carry `spoolmanId`. A Spoolstock row has only
 * its own short id, so it carries none.
 */
export const LINKABLE_IDS: Record<SourceId, ReadonlyArray<keyof CrossIds>> = {
  spoolman: ["spoolstockShortId", "spoolioId", "tigertagUid"],
  spoolstock: [],
  spoolio: ["spoolmanId", "spoolstockShortId"],
  tigertag: ["spoolmanId"],
  threeDfp: ["spoolmanId"],
  bambuddy: [],
  filameter: [],
  filadex: [],
  filamentdb: [],
  filamentDbApp: [],
  spoolmaster: [],
  spoolhoarder: [],
  spoolapp: [],
  spoolkeep: [],
  printstudio: [],
};

/** Cross-ids the target can hold but does not have yet. */
function missingLinks(
  target: CommonSpool | undefined,
  links: CrossIds,
  source: SourceId,
): CrossIds {
  const out: CrossIds = {};
  for (const key of LINKABLE_IDS[source]) {
    if (links[key] !== undefined && target?.crossIds[key] === undefined) {
      (out as Record<string, unknown>)[key] = links[key];
    }
  }
  return out;
}

function unquoteExtra(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      return typeof parsed === "string" ? parsed.trim() || null : trimmed;
    } catch {
      return trimmed.slice(1, -1).trim() || null;
    }
  }
  return trimmed;
}

/** A whole number from 1 to 255 in a source's text or number field, or `undefined`. */
function byteValue(value: unknown): number | undefined {
  const text = typeof value === "string" ? unquoteExtra(value) : value;
  if (text == null || text === "") return undefined;
  const number = Math.round(Number(text));
  return Number.isFinite(number) && number >= 1 ? Math.min(255, number) : undefined;
}

function httpUrl(value: unknown): string | undefined {
  const text = unquoteExtra(value);
  if (!text) return undefined;
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function sourceMetadata(members: SpoolGroup["members"]): PlannedCreate["metadata"] | undefined {
  const tags = new Set<string>();
  let purchaseUrl: string | null = null;
  let imageUrl: string | undefined;
  let dryingTemp: number | undefined;
  let dryingTime: number | undefined;
  for (const member of Object.values(members)) {
    if (!member?.raw || typeof member.raw !== "object" || Array.isArray(member.raw)) continue;
    const raw = member.raw as Record<string, unknown>;
    const filament =
      raw["filament"] && typeof raw["filament"] === "object" && !Array.isArray(raw["filament"])
        ? (raw["filament"] as Record<string, unknown>)
        : undefined;
    for (const list of [raw["tags"], filament?.["tags"]]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const text = String(item).trim();
        if (text) tags.add(text);
      }
    }
    for (const bag of [filament, filament?.["extra"], raw["extra"]]) {
      if (!bag || typeof bag !== "object" || Array.isArray(bag)) continue;
      const fields = bag as Record<string, unknown>;
      imageUrl ??= httpUrl(fields["image_url"]) ?? httpUrl(fields["image"]);
      dryingTemp ??= byteValue(fields["drying_temp"] ?? fields["dry_temp"]);
      dryingTime ??= byteValue(fields["drying_time"] ?? fields["dry_time"]);
    }
    if (!purchaseUrl) {
      for (const bag of [raw["extra"], filament?.["extra"]]) {
        if (!bag || typeof bag !== "object" || Array.isArray(bag)) continue;
        for (const [k, v] of Object.entries(bag as Record<string, unknown>)) {
          if (!/(purchase|buy|store|shop|url|link)/i.test(k)) continue;
          const text = unquoteExtra(v);
          if (text && /^https?:\/\//i.test(text)) {
            purchaseUrl = text;
            break;
          }
        }
        if (purchaseUrl) break;
      }
    }
  }
  if (!tags.size && !purchaseUrl && !imageUrl && !dryingTemp && !dryingTime) return undefined;
  return {
    ...(tags.size ? { tags: [...tags] } : {}),
    ...(purchaseUrl ? { purchaseUrl } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(dryingTemp ? { dryingTemp } : {}),
    ...(dryingTime ? { dryingTime } : {}),
  };
}

function planTigertagEnrichment(
  member: CommonSpool,
  values: SpoolValues,
  targets: ReadonlyMap<ComparableField, FieldValue>,
  changes: FieldChange[],
  metadata: PlannedCreate["metadata"] | undefined,
): string[] {
  const records = (member.raw as Partial<TigertagRaw> | undefined)?.records;
  if (!records?.length) return [];
  const changing = new Set(changes.map(({ field }) => field));
  // A native field edit can be excluded separately in Apply, so it cannot supply metadata here.
  const location = member.unavailable?.includes("location")
    ? values.location
    : changing.has("location")
      ? null
      : member.location;
  const noteChange = changes.find(({ field }) => field === "comment");
  const originalNote = records[0]?.["message"];
  const comment = noteChange
    ? (noteChange.to as string | null)
    : typeof originalNote === "string"
      ? originalNote
      : member.comment;
  const canEnrichNote = noteChange || records.every((record) => record["message"] === originalNote);
  if (canEnrichNote && (!targets.has("comment") || comment)) {
    const note = enrichedNote(
      comment,
      { ...values, location },
      member.crossIds.spoolmanId,
      metadata?.purchaseUrl,
    );
    if (note !== comment) {
      if (noteChange) noteChange.to = note;
      else changes.push({ field: "comment", from: member.comment, to: note });
    }
  }
  const tags = enrichmentTags(
    {
      location,
      material: changing.has("material") ? null : member.material,
      initialWeight: changing.has("initialWeight") ? null : member.initialWeight,
      remainingWeight: changing.has("remainingWeight") ? null : member.remainingWeight,
    },
    metadata,
  );
  return [...new Set(records.flatMap((record) => missingTags(record["tags"], tags)))];
}

/**
 * Turns resolutions into per-service changes. Groups with a pending match suggestion
 * (`pendingGroupIds`) are not created anywhere yet: if the suggestion is right, the spool already
 * exists there.
 */
export function buildPlan(
  groups: SpoolGroup[],
  resolutions: ReadonlyMap<string, GroupResolution>,
  pendingGroupIds: ReadonlySet<string> = new Set(),
  edits: ReadonlyMap<string, BulkEdit> = new Map(),
  recordEdits: RecordEdits = new Map(),
): Map<SourceId, PlannedChange[]> {
  const plan = new Map<SourceId, PlannedChange[]>();
  const push = (change: PlannedChange) => {
    const changes = plan.get(change.source);
    if (changes) changes.push(change);
    else plan.set(change.source, [change]);
  };

  const ambiguous = ambiguousCrossIds(groups);

  for (const group of groups) {
    const stored = resolutions.get(group.id) ?? defaultResolution(group);
    const resolution = {
      ...stored,
      values: cleanedValues(group, stored.values, recordEdits),
    };
    const links = groupLinks(group, ambiguous);
    const edit = edits.get(group.id);
    for (const source of WRITABLE_SOURCE_IDS) {
      const member = group.members[source];
      if (!member) continue;
      const changes: FieldChange[] = [];
      const targets = new Map<ComparableField, FieldValue>();
      for (const key in resolution.values) {
        targets.set(key as ComparableField, resolution.values[key as ComparableField]!);
      }
      // Accepted record edits (data cleanup) fill fields the person did not resolve themselves.
      const own = recordEdits.get(recordKey(member));
      const ownFields = new Set<ComparableField>();
      if (own) {
        for (const key in own) {
          const to = own[key as ComparableField];
          if (to === undefined) continue;
          const resolved = targets.get(key as ComparableField);
          if (resolved !== undefined && !strictValuesEqual(resolved, to)) continue;
          targets.set(key as ComparableField, to);
          ownFields.add(key as ComparableField);
        }
      }
      // A bulk edit overrides the resolved value; a tag is added to the resolved or member's note.
      for (const field of BULK_EDIT_FIELDS) {
        const edited = editedField(
          edit,
          field,
          targets.has(field) ? targets.get(field)! : member[field],
        );
        if (edited !== undefined) targets.set(field, edited);
      }
      for (const [field, to] of targets) {
        if (!SOURCE_FIELDS[source].has(field) || member.unavailable?.includes(field)) continue;
        // A cleanup must register even when it only changes case or spacing.
        const same =
          ownFields.has(field) && targets.get(field) === own?.[field]
            ? strictValuesEqual(member[field], to)
            : valuesEqual(field, member[field], to, source);
        if (!same)
          changes.push({
            field,
            from: cloneFieldValue(member[field]),
            to: cloneFieldValue(to),
          });
      }
      const memberLinks = missingLinks(member, links, source);
      const tigertagTags =
        source === "tigertag" && presentSources(group).length > 1
          ? planTigertagEnrichment(
              member,
              applyEditToValues(mergedValues(group, resolution, recordEdits), edit),
              targets,
              changes,
              sourceMetadata(group.members),
            )
          : [];
      if (changes.length || Object.keys(memberLinks).length || tigertagTags.length) {
        push({
          kind: "update",
          source,
          groupId: group.id,
          spool: member,
          changes,
          links: memberLinks,
          ...(tigertagTags.length ? { tigertagTags } : {}),
        });
      }
    }
    for (const source of WRITABLE_SOURCE_IDS) {
      if (!resolution.createIn.includes(source)) continue;
      if (group.members[source] || pendingGroupIds.has(group.id)) continue;
      const metadata = source === "tigertag" ? sourceMetadata(group.members) : undefined;
      push({
        kind: "create",
        source,
        groupId: group.id,
        values: applyEditToValues(mergedValues(group, resolution, recordEdits), edit),
        links: missingLinks(undefined, links, source),
        groupIds: links,
        ...(metadata ? { metadata } : {}),
      });
    }
  }
  return plan;
}
