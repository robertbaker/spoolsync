import type { PlannedChange } from "@spoolsync/core/core/compare";
import type { LoadResult, WritableSourceId } from "@spoolsync/core/core/model";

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
        ? "Download Spoolman JSON"
        : source === "tigertag"
          ? "Download TigerTag .ttag"
          : source === "bambuddy"
            ? "Download Bambuddy CSV"
            : "Download ZIP";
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
      label: source === "filamentdb" ? "Download JSON" : "Download CSV",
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
      return isApi
        ? ""
        : "Loaded from a file, so changes are saved as a download: every spool in Spoolman's API format, which other tools (and spoolio.net) can read. Spoolman and Spoolman-NG cannot import this file; to write changes to Spoolman, load it from its server.";
    case "spoolio":
      return "Print logs and settings are kept as they were in your Spoolio export.";
    case "tigertag":
      if (isApi) {
        return "Loaded from the TigerTag cloud: Apply writes only the changed fields (both chips of a twin) to your account.";
      }
      return (loaded as { file?: { exportedBy?: string | null } }).file?.exportedBy
        ? "Contains changed and new materials. Choose Restore in Studio's preview to keep IDs and remaining weights; it should already be selected for the exporting account."
        : "Choose Restore in Studio's import preview, even on an empty account. Restore keeps IDs and remaining weights; Import creates copies and resets weights to full.";
    case "bambuddy":
      return isApi
        ? "Loaded from your server: Apply creates, updates and archives spools through its API, which needs an API key with the Manage inventory scope. Writing a remaining weight locks that spool's weight against AMS auto-sync. The CSV download only creates new spools."
        : "Bambuddy CSV imports always create entries. This file contains newly selected spools. Import it once, then reload your Bambuddy inventory before generating another export.";
    case "filadex":
      return "JSON preserves Filadex fields and IDs; CSV matches Filadex's own CSV import.";
    case "filamentdb":
      return isApi
        ? "Loaded from your server: Apply writes each changed spool through POST /api/spools. The ZIP download can go to /api/spools/import."
        : "A ZIP of one JSON file per spool, which FilamentDB's /api/spools/import accepts. The JSON list is for POSTing one spool at a time to /api/spools.";
    case "filameter":
      return "JSON preserves the FilaMeter backup and document IDs; CSV is available for its mapped CSV importer.";
    case "threeDfp":
      return "Download a 3DFilamentProfiles export in JSON or CSV.";
    default:
      return "";
  }
}
