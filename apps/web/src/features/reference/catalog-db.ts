import { indexedDbTransaction, openIndexedDb } from "@r5industries/shared/browser";

/**
 * Where kept reference catalogs' records live. A catalog can hold tens of thousands of records, far
 * beyond what localStorage (about 5 MB per site, as text) holds, so they go to IndexedDB. The small
 * description of each stays in localStorage (see `reference.ts`), so the page can tell at once what
 * is kept. Everything here tolerates storage being blocked or missing (a private window, cleared
 * site data): it reports "nothing kept" or "not stored", never throws.
 */
export interface CatalogBodies {
  get(id: string): Promise<unknown | null>;
  put(id: string, value: unknown): Promise<boolean>;
  /** Removes one catalog, or all of them without an id. */
  remove(id?: string): Promise<void>;
}

const DB_NAME = "spoolsync-reference";
const STORE = "catalogs";

/** Runs one request in a transaction; resolves with the request's result, or `fallback`. */
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest | null,
  fallback: T,
): Promise<T> {
  try {
    const db = await openIndexedDb(DB_NAME, 1, STORE);
    try {
      const result = await indexedDbTransaction(db, STORE, mode, (store) => {
        return action(store) ?? undefined;
      });
      return mode === "readonly" ? (result as T) : (true as T);
    } finally {
      db.close();
    }
  } catch {
    return fallback;
  }
}

export const browserCatalogBodies: CatalogBodies = {
  async get(id) {
    const value = await run<unknown>("readonly", (store) => store.get(id), null);
    return value ?? null;
  },
  put: (id, value) => run<boolean>("readwrite", (store) => store.put(value, id), false),
  async remove(id) {
    await run<boolean>("readwrite", (store) => (id ? store.delete(id) : store.clear()), false);
  },
};
