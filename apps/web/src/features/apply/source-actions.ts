import type { PlannedChange } from "@spoolsync/core/core/compare";
import type { LoadResult, WritableSourceId } from "@spoolsync/core/core/model";

import { tr } from "../../i18n";

export interface ExtraDownloadAction {
  label: string;
  alternateIndex?: number;
  disabled: boolean;
}

/**
 * Secondary download buttons (API file fallback and alternate CSV/JSON formats) matching Astro's
 * `sourceActions`.
 */
export function extraDownloadActions(
  source: WritableSourceId,
  loaded: LoadResult | undefined,
  included: readonly PlannedChange[],
  busy: boolean,
): ExtraDownloadAction[] {
  if (!loaded) return [];
  const actions: ExtraDownloadAction[] = [];
  const hasChanges = included.length > 0;
  const hasCreates = included.some((change) => change.kind === "create");
  const isApi = loaded.origin === "api";

  if (isApi) {
    const label =
      source === "spoolman"
        ? tr("app.dl.spoolman")
        : source === "tigertag"
          ? tr("app.dl.tigertag")
          : source === "bambuddy"
            ? tr("app.dl.bambuddy")
            : tr("app.dl.zip");
    actions.push({
      label,
      disabled: busy || (source === "bambuddy" ? !hasCreates : !hasChanges),
    });
  }

  if (
    source === "threeDfp" ||
    source === "filameter" ||
    source === "filadex" ||
    source === "filamentdb"
  ) {
    actions.push({
      label: source === "filamentdb" ? tr("app.dl.json") : tr("app.dl.csv"),
      alternateIndex: 0,
      disabled: busy || !hasChanges,
    });
  }

  return actions;
}

/** Per-service export/apply guidance note matching Astro's `sourceActions`. */
export function sourceActionNote(source: WritableSourceId, loaded: LoadResult | undefined): string {
  if (!loaded) return "";
  const isApi = loaded.origin === "api";
  switch (source) {
    case "spoolman":
      return isApi ? "" : tr("app.dl.note.spoolman");
    case "spoolio":
      return tr("app.dl.note.spoolio");
    case "tigertag":
      if (isApi) {
        return tr("app.dl.note.tigertagApi");
      }
      return (loaded as { file?: { exportedBy?: string | null } }).file?.exportedBy
        ? tr("app.dl.note.tigertagExported")
        : tr("app.dl.note.tigertag");
    case "bambuddy":
      return isApi ? tr("app.dl.note.bambuddyApi") : tr("app.dl.note.bambuddy");
    case "filadex":
      return tr("app.dl.note.filadex");
    case "filamentdb":
      return isApi ? tr("app.dl.note.filamentdbApi") : tr("app.dl.note.filamentdb");
    case "filameter":
      return tr("app.dl.note.filameter");
    case "threeDfp":
      return tr("app.dl.note.threeDfp");
    default:
      return "";
  }
}
