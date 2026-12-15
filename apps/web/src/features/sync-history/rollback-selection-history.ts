import { createSelectionHistoryStore } from "../selection/history-storage";

export const { load: readRollbackSelection, save: saveRollbackSelection } =
  createSelectionHistoryStore("spoolsync:rollback-selections");
