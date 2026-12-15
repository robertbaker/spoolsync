import {
  parseOrganizeState,
  serializeOrganizeState,
  type OrganizeState,
} from "@spoolsync/core/workflow";
import { local, read, write } from "@spoolsync/web-shared/browser/storage-access";

const ORGANIZE_KEY = "spoolsync:organize";

export interface OrganizeStore {
  /** Saved progress, or null when there is none or it cannot be read. */
  load(): OrganizeState | null;
  save(state: OrganizeState): boolean;
}

export interface TextStorage {
  read(key: string): string | null;
  write(key: string, value: string): boolean;
}

export function createOrganizeStore(storage: TextStorage): OrganizeStore {
  return {
    load() {
      try {
        const saved = storage.read(ORGANIZE_KEY);
        return saved ? parseOrganizeState(saved) : null;
      } catch {
        return null;
      }
    },
    save: (state) => storage.write(ORGANIZE_KEY, serializeOrganizeState(state)),
  };
}

export const organizeStore = createOrganizeStore({
  read: (key) => read(local, key),
  write: (key, value) => write(local, key, value),
});
