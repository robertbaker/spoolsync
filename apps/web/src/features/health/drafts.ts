import { SOURCE_IDS, type LoadResult } from "@spoolsync/core/core/model";
import { HEALTH_CORRECTION_FIELDS, type CorrectableHealthIssue } from "@spoolsync/core/workflow";
import { healthHistoryLimit, type HealthBatchState } from "@spoolsync/core/workflow";
import { read, session, write } from "@spoolsync/web-shared/browser/storage-access";
import { z } from "zod";

const batchKey = "spoolsync:health-draft";
const editorKey = (surface: "health" | "preview") => `spoolsync:health-editor:${surface}`;
const issue = z.custom<CorrectableHealthIssue>(
  (value) => typeof value === "string" && Object.hasOwn(HEALTH_CORRECTION_FIELDS, value),
);
const keys = z.array(z.string());
const fix = z.object({
  id: z.number().int().positive(),
  issue,
  value: z.union([z.string(), z.number()]),
  spoolKeys: keys.transform((values) => new Set(values)),
});
const step = z.object({ fixes: z.array(fix), action: z.string() });
const batchDraft = z.object({
  version: z.literal(1),
  scope: z.string(),
  batch: z.object({
    fixes: z.array(fix),
    undo: z.array(step).max(healthHistoryLimit),
    redo: z.array(step).max(healthHistoryLimit),
    nextId: z.number().int().positive(),
  }),
  excluded: keys,
});
const selectionStep = z.object({ keys, action: z.string() });
const editorDraft = z.object({
  version: z.literal(1),
  scope: z.string(),
  editor: z.object({
    opened: z.boolean(),
    adding: z.boolean(),
    issue: issue.optional(),
    editingId: z.number().int().positive().nullable(),
    selected: keys,
    undo: z.array(selectionStep).max(healthHistoryLimit),
    redo: z.array(selectionStep).max(healthHistoryLimit),
    selectedOnly: z.boolean(),
    grams: z.number().optional(),
    location: z.string(),
    filters: z.object({
      search: z.string(),
      brand: z.string().nullable(),
      material: z.string().nullable(),
      source: z.union([z.enum(SOURCE_IDS), z.literal("")]),
    }),
  }),
});

export type HealthEditorDraft = z.infer<typeof editorDraft>["editor"];

/** Use the loaded snapshot identity, so reused spool IDs cannot pick up another inventory's fixes. */
export function healthDraftScope(inventories: Iterable<LoadResult>): string {
  return JSON.stringify(
    [...inventories]
      .toSorted((a, b) => a.source.localeCompare(b.source))
      .map(({ source, loadedAt, origin }) => [source, loadedAt, origin]),
  );
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(read(session, key) ?? "null");
  } catch {
    return null;
  }
}

export function readHealthDraft(scope: string) {
  const result = batchDraft.safeParse(readJson(batchKey));
  if (!result.success || result.data.scope !== scope) return null;
  return result.data;
}

export function saveHealthDraft(
  scope: string,
  batch: HealthBatchState,
  excluded: ReadonlySet<string>,
): boolean {
  return write(
    session,
    batchKey,
    JSON.stringify({ version: 1, scope, batch, excluded }, (_key, value: unknown) =>
      value instanceof Set ? [...value] : value,
    ),
  );
}

export function readHealthEditor(scope: string, surface: "health" | "preview") {
  const result = editorDraft.safeParse(readJson(editorKey(surface)));
  return result.success && result.data.scope === scope ? result.data.editor : undefined;
}

export function saveHealthEditor(
  scope: string,
  surface: "health" | "preview",
  editor: HealthEditorDraft,
): boolean {
  return write(session, editorKey(surface), JSON.stringify({ version: 1, scope, editor }));
}

export function clearHealthDrafts(): void {
  for (const key of [batchKey, editorKey("health"), editorKey("preview")])
    write(session, key, null);
}
