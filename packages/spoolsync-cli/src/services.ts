import { loadBambuddyApi } from "@spoolsync/core/adapters/bambuddy";
import { loadFiladex } from "@spoolsync/core/adapters/filadex";
import { loadFilamentDb } from "@spoolsync/core/adapters/filamentdb";
import { loadFilamentDbApp } from "@spoolsync/core/adapters/filamentDbApp";
import { loadPrintStudioApi } from "@spoolsync/core/adapters/printstudio";
import { loadSpoolman } from "@spoolsync/core/adapters/spoolman";
import {
  applyAndReloadBambuddy,
  applyAndReloadPrintStudio,
  applyAndReloadFiladex,
  applyAndReloadFilamentDb,
  applyAndReloadFilamentDbApp,
  applyAndReloadSpoolman,
} from "@spoolsync/core/apply";
import type { PlannedChange } from "@spoolsync/core/core/compare";
import type { ApplyLogEntry, LoadResult, SourceId } from "@spoolsync/core/core/model";

import type { Options } from "./args";

export interface RemoteService {
  source: SourceId;
  label: string;
  load(): Promise<LoadResult>;
  /** Absent for read-only services, which are loaded but never written. */
  apply?(
    changes: PlannedChange[],
    progress: (done: number, total: number) => void,
  ): Promise<ApplyLogEntry[]>;
}

/**
 * The API key for Filament DB (hyiger): `--filament-db-token`, then FILAMENT_DB_API_KEY, then
 * FILAMENTDB_API_KEY, the name the Filament DB server itself reads. An empty variable is unset.
 */
export function filamentDbApiKey(
  options: Pick<Options, "filamentDbToken">,
  environment: Readonly<Record<string, string | undefined>>,
): string | undefined {
  return (
    options.filamentDbToken ||
    environment["FILAMENT_DB_API_KEY"] ||
    environment["FILAMENTDB_API_KEY"] ||
    undefined
  );
}

/**
 * Resolve each connection when its turn is reached, preserving service load/error order.
 *
 * @yields Each configured remote service.
 */
export function* remoteServices(
  options: Options,
  environment: Readonly<Record<string, string | undefined>>,
  target?: SourceId,
): Generator<RemoteService> {
  if (options.spoolmanUrl && (!target || target === "spoolman")) {
    const token = options.spoolmanToken ?? environment["SPOOLMAN_TOKEN"];
    const connection = {
      baseUrl: options.spoolmanUrl,
      ...(token ? { token } : {}),
    };
    yield {
      source: "spoolman",
      label: "Spoolman",
      load: () => loadSpoolman(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadSpoolman(connection, changes, progress)).log,
    };
  }
  if (options.filamentdbUrl && (!target || target === "filamentdb")) {
    const token = options.filamentdbToken ?? environment["FILAMENTDB_TOKEN"];
    const connection = {
      baseUrl: options.filamentdbUrl,
      ...(token ? { token } : {}),
    };
    yield {
      source: "filamentdb",
      label: "FilamentDB",
      load: () => loadFilamentDb(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadFilamentDb(connection, changes, progress)).log,
    };
  }
  if (options.filamentDbUrl && (!target || target === "filamentDbApp")) {
    const token = filamentDbApiKey(options, environment);
    const connection = {
      baseUrl: options.filamentDbUrl,
      ...(token ? { token } : {}),
    };
    yield {
      source: "filamentDbApp",
      label: "Filament DB",
      load: () => loadFilamentDbApp(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadFilamentDbApp(connection, changes, progress)).log,
    };
  }
  if (options.bambuddyUrl && (!target || target === "bambuddy")) {
    const apiKey = options.bambuddyToken ?? environment["BAMBUDDY_API_KEY"];
    if (!apiKey)
      throw new Error(
        "Set BAMBUDDY_API_KEY (or pass --bambuddy-token) to a Bambuddy API key. Reading needs the Read status scope; --apply also needs Manage inventory.",
      );
    const connection = { baseUrl: options.bambuddyUrl, apiKey };
    yield {
      source: "bambuddy",
      label: "Bambuddy",
      load: () => loadBambuddyApi(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadBambuddy(connection, changes, progress)).log,
    };
  }
  if (options.printstudioUrl && (!target || target === "printstudio")) {
    const operatorId = options.printstudioOperator ?? environment["PRINTSTUDIO_OPERATOR_ID"];
    if (!operatorId)
      throw new Error(
        "Set PRINTSTUDIO_OPERATOR_ID (or pass --printstudio-operator) to the trusted operator id of PrintStudio.",
      );
    const connection = { baseUrl: options.printstudioUrl, operatorId };
    yield {
      source: "printstudio",
      label: "PrintStudio",
      load: () => loadPrintStudioApi(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadPrintStudio(connection, changes, progress)).log,
    };
  }
  if (options.filadexUrl && options.filadexUser && (!target || target === "filadex")) {
    const password = environment["FILADEX_PASSWORD"];
    if (!password) throw new Error("Set FILADEX_PASSWORD to the Filadex account password.");
    const connection = {
      baseUrl: options.filadexUrl,
      username: options.filadexUser,
      password,
    };
    yield {
      source: "filadex",
      label: "Filadex",
      load: () => loadFiladex(connection),
      apply: async (changes, progress) =>
        (await applyAndReloadFiladex(connection, changes, progress)).log,
    };
  }
}
