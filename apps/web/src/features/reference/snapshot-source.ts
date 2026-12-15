import {
  decodeSnapshot,
  snapshotPath,
  type ReferenceProviderId,
  type ReferenceSnapshot,
} from "@spoolsync/core/core/reference";
import { SITE_URL } from "@spoolsync/web-shared/config/site";

import type { ReferenceSnapshots } from "./reference-controller";

/** Largest snapshot read; the biggest real one is about 5 MB of text. */
const MAX_SNAPSHOT_CHARS = 60_000_000;

/**
 * Where the catalog snapshots live. The website builds them (`tools/reference-snapshot.ts`, served
 * from `/reference/`); the app is on another origin and its Worker answers unknown paths with the
 * app shell, so it reads them from the website instead of its own host.
 */
export const REFERENCE_SNAPSHOT_BASE = new URL("/", SITE_URL).href;

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Reads the website's catalog snapshots across origins, without cookies or a referrer. A snapshot
 * that is missing, blocked (the website does not allow the app's origin), not JSON (an HTML page),
 * too large, or of another version gives `null`, and the controller fetches the service live.
 */
export function createSnapshotSource(
  base: string = REFERENCE_SNAPSHOT_BASE,
  request: Fetch = (input, init) => fetch(input, init),
): ReferenceSnapshots {
  return {
    async load(
      providerId: ReferenceProviderId,
      signal?: AbortSignal,
    ): Promise<ReferenceSnapshot | null> {
      try {
        const response = await request(new URL(snapshotPath(providerId), base).href, {
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          ...(signal ? { signal } : {}),
        });
        if (!response.ok) return null;
        const text = await response.text();
        if (text.length > MAX_SNAPSHOT_CHARS) return null;
        return decodeSnapshot(JSON.parse(text));
      } catch {
        return null;
      }
    },
  };
}
