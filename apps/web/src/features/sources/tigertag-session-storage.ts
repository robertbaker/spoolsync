import type { TigertagSession } from "@spoolsync/core/adapters/tigertag/cloud";
import { read, write, local, session } from "@spoolsync/web-shared/browser/storage-access";

import { invalidateApiInventory } from "./invalidate-inventory";

const TIGERTAG_SESSION_KEY = "spoolsync:tigertag-session";

function isTigertagSession(value: unknown): value is TigertagSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const session = value as Record<string, unknown>;
  return (
    typeof session["uid"] === "string" &&
    session["uid"] !== "" &&
    typeof session["refreshToken"] === "string" &&
    session["refreshToken"] !== "" &&
    typeof session["email"] === "string" &&
    typeof session["idToken"] === "string" &&
    typeof session["expiresAt"] === "number" &&
    Number.isFinite(session["expiresAt"])
  );
}

/**
 * The TigerTag cloud session (tokens, never the password). Kept in localStorage when the user chose
 * to stay signed in, otherwise for this tab only.
 */
export function loadTigertagSession(): (TigertagSession & { remember: boolean }) | null {
  for (const [storage, remember] of [
    [local, true],
    [session, false],
  ] as const) {
    const raw = read(storage, TIGERTAG_SESSION_KEY);
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isTigertagSession(parsed)) return { ...parsed, remember };
    } catch {
      // fall through
    }
  }
  return null;
}

export function saveTigertagSession(value: TigertagSession, remember: boolean): void {
  if (loadTigertagSession()?.uid !== value.uid) {
    invalidateApiInventory("tigertag");
  }
  write(remember ? local : session, TIGERTAG_SESSION_KEY, JSON.stringify(value));
  write(remember ? session : local, TIGERTAG_SESSION_KEY, null);
}

/**
 * Saves tokens a refresh returned, unless the person signed out or changed account while it ran. A
 * late refresh must not bring back a session that has ended or replace the current account's.
 */
export function saveRefreshedTigertagSession(
  value: TigertagSession,
  remember: boolean,
  expected: Pick<TigertagSession, "uid" | "idToken" | "refreshToken">,
): void {
  const current = loadTigertagSession();
  if (
    current?.uid === expected.uid &&
    current.idToken === expected.idToken &&
    current.refreshToken === expected.refreshToken
  )
    saveTigertagSession(value, remember);
}

export function clearTigertagSession(): void {
  invalidateApiInventory("tigertag");
  write(local, TIGERTAG_SESSION_KEY, null);
  write(session, TIGERTAG_SESSION_KEY, null);
}
