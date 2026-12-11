import { parseRollback, serializeRollback } from "@spoolsync/core/workflow";

import { local, read, write } from "~/lib/browser/storage/access";
import { cleanErrorText, SYNC_ROLLBACK_RESULTS_KEY } from "~/lib/browser/storage/sync-history";

import type { HistoryRollback } from "./history-rollback";
import { rollbackOutcomeStatuses, type RollbackOutcome } from "./rollback-outcomes";

const maxReports = 20;
const maxAttempts = 20;
const maxCharacters = 1_000_000;
const maxMessages = 100;

type AttemptKind = "rollback" | "retry" | "earlier";

export interface RollbackAttempt {
  id: string;
  kind: AttemptKind;
  outcomes: readonly RollbackOutcome[];
  messages: readonly string[];
  at: string;
  updatedAt: string;
}

export interface RollbackReport {
  attempts: readonly RollbackAttempt[];
}

type Result = readonly [RollbackOutcome["status"], string];
interface StoredAttempt extends Omit<RollbackAttempt, "outcomes"> {
  rows: readonly (readonly [number, ...Result])[];
}

interface StoredReport {
  id: string;
  identity: string;
  document: string;
  attempts: readonly StoredAttempt[];
}

function isStatus(value: unknown): value is RollbackOutcome["status"] {
  return rollbackOutcomeStatuses.some((status) => status === value);
}

function isMessageList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((message) => typeof message === "string");
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isAttempt(value: unknown): value is StoredAttempt {
  if (!value || typeof value !== "object") return false;
  const attempt = value as Partial<StoredAttempt>;
  return (
    typeof attempt.id === "string" &&
    (attempt.kind === "rollback" || attempt.kind === "retry" || attempt.kind === "earlier") &&
    isDate(attempt.at) &&
    isDate(attempt.updatedAt) &&
    isMessageList(attempt.messages) &&
    Array.isArray(attempt.rows) &&
    attempt.rows.every(
      (row: unknown) =>
        Array.isArray(row) &&
        row.length === 3 &&
        Number.isSafeInteger(row[0]) &&
        row[0] >= 0 &&
        isStatus(row[1]) &&
        typeof row[2] === "string",
    )
  );
}

function readStoredReport(value: unknown): StoredReport | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<StoredReport> & {
    rows?: unknown;
    messages?: unknown;
    updatedAt?: unknown;
  };
  if (
    typeof item.id !== "string" ||
    typeof item.identity !== "string" ||
    typeof item.document !== "string"
  )
    return null;
  const { id, identity, document } = item;
  if (Array.isArray(item.attempts)) {
    const attempts = item.attempts.filter(isAttempt).slice(-maxAttempts);
    return attempts.length ? { id, identity, document, attempts } : null;
  }
  // Earlier releases saved one cumulative report. Keep it as one imported entry.
  if (!isDate(item.updatedAt) || !isMessageList(item.messages) || !Array.isArray(item.rows))
    return null;
  const rows: StoredAttempt["rows"] = item.rows.flatMap((row, index) =>
    Array.isArray(row) && row.length === 2 && isStatus(row[0]) && typeof row[1] === "string"
      ? [[index, row[0], row[1]] as const]
      : [],
  );
  if (!rows.length || rows.length !== item.rows.length) return null;
  return {
    id,
    identity,
    document,
    attempts: [
      {
        id,
        kind: "earlier",
        at: item.updatedAt,
        updatedAt: item.updatedAt,
        messages: item.messages,
        rows,
      },
    ],
  };
}

function readReports(): StoredReport[] {
  try {
    const value: unknown = JSON.parse(read(local, SYNC_ROLLBACK_RESULTS_KEY) ?? "[]");
    return Array.isArray(value)
      ? value
          .map(readStoredReport)
          .filter((item) => item !== null)
          .slice(0, maxReports)
      : [];
  } catch {
    return [];
  }
}

export function savedRollbackReportIds(): ReadonlySet<string> {
  return new Set(readReports().map(({ id }) => id));
}

function documentFields(document: HistoryRollback["document"]) {
  return document.updates.flatMap(({ sourceId, label, changes }) =>
    changes.map(({ field, before, after }) => ({
      sourceId,
      label,
      field,
      from: after,
      to: before,
    })),
  );
}

export function readRollbackReport(
  id: string,
): { rollback: HistoryRollback; report: RollbackReport } | null {
  const stored = readReports().find((report) => report.id === id);
  if (!stored) return null;
  try {
    const document = parseRollback(stored.document);
    if (document.source !== "spoolman") return null;
    const fields = documentFields(document);
    const attempts = stored.attempts.flatMap(({ rows, ...attempt }): RollbackAttempt[] => {
      if (
        !rows.length ||
        rows.some(([index]) => index >= fields.length) ||
        new Set(rows.map(([index]) => index)).size !== rows.length
      )
        return [];
      return [
        {
          ...attempt,
          outcomes: rows.map(([index, status, reason]) => ({
            ...fields[index]!,
            status,
            reason,
          })),
        },
      ];
    });
    return attempts.length
      ? { rollback: { id, identity: stored.identity, document }, report: { attempts } }
      : null;
  } catch {
    return null;
  }
}

const fieldKey = ({ sourceId, field }: Pick<RollbackOutcome, "sourceId" | "field">) =>
  JSON.stringify([sourceId, field]);

/** Add one real attempt or update the readback of that same attempt. */
export function saveRollbackAttempt(rollback: HistoryRollback, attempt: RollbackAttempt): boolean {
  const reports = readReports();
  const existing = reports.find(({ id }) => id === rollback.id);
  const outcomes = new Map(attempt.outcomes.map((row) => [fieldKey(row), row]));
  const rows = documentFields(rollback.document).flatMap((field, index) => {
    const outcome = outcomes.get(fieldKey(field));
    return outcome ? [[index, outcome.status, cleanErrorText(outcome.reason)] as const] : [];
  });
  if (!rows.length) return false;
  const { id, kind, at, updatedAt } = attempt;
  const updated: StoredAttempt = {
    id,
    kind,
    at,
    updatedAt,
    rows,
    messages: attempt.messages.slice(0, maxMessages).map(cleanErrorText),
  };
  const attempts = [...(existing?.attempts ?? [])];
  const index = attempts.findIndex((item) => item.id === id);
  if (index < 0) attempts.push(updated);
  else attempts[index] = updated;
  const next: StoredReport = {
    id: rollback.id,
    identity: rollback.identity,
    document: serializeRollback(rollback.document),
    attempts: attempts.slice(-maxAttempts),
  };
  const remaining = reports.filter((item) => item.id !== rollback.id).slice(0, maxReports - 1);
  while (next.attempts.length) {
    const json = JSON.stringify([next, ...remaining]);
    if (json.length <= maxCharacters && write(local, SYNC_ROLLBACK_RESULTS_KEY, json)) return true;
    if (remaining.length) remaining.pop();
    else if (next.attempts.length > 1) next.attempts = next.attempts.slice(1);
    else break;
  }
  return false;
}
