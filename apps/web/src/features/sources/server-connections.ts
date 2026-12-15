import {
  isWritableSource,
  type LoadResult,
  type SourceId,
  type WritableSourceId,
} from "@spoolsync/core/core/model";
import { SERVICE_VIEWS } from "@spoolsync/web-shared/features/services/services";

import { tr } from "../../i18n";
import {
  clearBambuddyConnection,
  clearFilamentDbConnection,
  loadBambuddyConnection,
  loadFilamentDbConnection,
  saveBambuddyConnection,
  saveFilamentDbConnection,
} from "./api-connection-storage";

/** Address and credential as the form holds them; the secret is an API key or session token. */
export interface ServerCredentials {
  baseUrl: string;
  secret: string;
}

/** What the generic server connection form needs from one service. */
export interface ServerConnectionService {
  source: ServerSourceId;
  title: string;
  description: string;
  urlLabel: string;
  urlPlaceholder: string;
  secretLabel: string;
  secretHint: string;
  secretRequired: boolean;
  saved(): ServerCredentials | null;
  /** Saves after a successful fetch; returns whether the saved address or secret changed. */
  save(credentials: ServerCredentials): boolean;
  clear(): void;
  load(credentials: ServerCredentials): Promise<LoadResult>;
}

export type ServerSourceId = "bambuddy" | "filamentdb";

export function normalizeServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

/**
 * Bambuddy and FilamentDB are read with an address and one secret, stored for this tab only by the
 * shared browser storage. Adapters are imported when a fetch runs so the Load screen stays small.
 */
export const SERVER_CONNECTIONS = {
  bambuddy: {
    source: "bambuddy",
    get title() {
      return tr("app.server.bambuddy.title");
    },
    get description() {
      return tr("app.server.bambuddy.description");
    },
    get urlLabel() {
      return tr("app.server.bambuddy.urlLabel");
    },
    urlPlaceholder: "http://bambuddy.local:8000",
    get secretLabel() {
      return tr("app.server.bambuddy.secretLabel");
    },
    get secretHint() {
      return tr("app.server.bambuddy.secretHint");
    },
    secretRequired: true,
    saved() {
      const saved = loadBambuddyConnection();
      return saved ? { baseUrl: saved.baseUrl, secret: saved.apiKey } : null;
    },
    save({ baseUrl, secret }) {
      const before = loadBambuddyConnection();
      saveBambuddyConnection({ baseUrl, apiKey: secret });
      return before?.baseUrl !== baseUrl || before?.apiKey !== secret;
    },
    clear: clearBambuddyConnection,
    async load({ baseUrl, secret }) {
      const { loadBambuddyApi } = await import("@spoolsync/core/adapters/bambuddy");
      return loadBambuddyApi({ baseUrl, apiKey: secret });
    },
  },
  filamentdb: {
    source: "filamentdb",
    get title() {
      return tr("app.server.filamentdb.title");
    },
    get description() {
      return tr("app.server.filamentdb.description");
    },
    get urlLabel() {
      return tr("app.server.filamentdb.urlLabel");
    },
    urlPlaceholder: "http://filamentdb.local:3000",
    get secretLabel() {
      return tr("app.server.filamentdb.secretLabel");
    },
    get secretHint() {
      return tr("app.server.filamentdb.secretHint");
    },
    secretRequired: false,
    saved() {
      const saved = loadFilamentDbConnection();
      return saved ? { baseUrl: saved.baseUrl, secret: saved.token ?? "" } : null;
    },
    save({ baseUrl, secret }) {
      const before = loadFilamentDbConnection();
      const token = secret || undefined;
      saveFilamentDbConnection({ baseUrl, ...(token ? { token } : {}) });
      return before?.baseUrl !== baseUrl || before?.token !== token;
    },
    clear: clearFilamentDbConnection,
    async load({ baseUrl, secret }) {
      const { loadFilamentDb } = await import("@spoolsync/core/adapters/filamentdb");
      return loadFilamentDb({ baseUrl, ...(secret ? { token: secret } : {}) });
    },
  },
} as const satisfies Record<ServerSourceId, ServerConnectionService>;

/** Services the browser can read from their server, from the shared registry. */
export const BROWSER_API_SOURCES: readonly SourceId[] = SERVICE_VIEWS.filter(
  (service) => service.apiInBrowser,
).map((service) => service.id);

/** Services the browser can write back to after loading them from their server. */
export const WRITABLE_API_SOURCES: readonly WritableSourceId[] = SERVICE_VIEWS.flatMap((service) =>
  service.apiWriteInBrowser && isWritableSource(service.id) ? [service.id] : [],
);
