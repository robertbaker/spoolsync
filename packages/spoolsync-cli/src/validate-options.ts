import { splitPairKey } from "@spoolsync/core/core/match";
import {
  WRITABLE_SOURCE_IDS,
  type SourceId,
  type WritableSourceId,
} from "@spoolsync/core/core/model";

import { pairArg } from "./decisions";
import type { Options } from "./options";
import { urlCredential } from "./url-credentials";
import { SOURCE_KEYS } from "./user-config";

function isLoaded(options: Options, source: SourceId): boolean {
  return (
    options.inputs.has(source) ||
    options.empty.includes(source as WritableSourceId) ||
    (source === "spoolman" && !!options.spoolmanUrl) ||
    (source === "filamentdb" && !!options.filamentdbUrl) ||
    (source === "filamentDbApp" && !!options.filamentDbUrl) ||
    (source === "bambuddy" && !!options.bambuddyUrl) ||
    (source === "printstudio" && !!options.printstudioUrl) ||
    (source === "filadex" && !!options.filadexUrl)
  );
}

function inventoryCount(options: Options): number {
  return (
    options.inputs.size +
    options.empty.length +
    (options.spoolmanUrl ? 1 : 0) +
    (options.filamentdbUrl ? 1 : 0) +
    (options.filamentDbUrl ? 1 : 0) +
    (options.bambuddyUrl ? 1 : 0) +
    (options.printstudioUrl ? 1 : 0) +
    (options.filadexUrl ? 1 : 0)
  );
}

export function isInventoryReportOnly(options: Options): boolean {
  return (
    options.summary ||
    options.reorder ||
    (!options.cleanup &&
      !options.reference &&
      (options.cleanupReport || options.referenceReport !== undefined))
  );
}

/**
 * Removes defaults from a settings or `--config` file that this run has no use for. They were never
 * asked for here, so a saved `--low-threshold` must not stop a comparison the way typing it would.
 * Anything on the command line stays, and `validateOptions` still judges it.
 */
export function dropUnusableDefaults(options: Options, fromFiles: ReadonlySet<string>): void {
  if (options.saveConfig) return;
  const saved = (key: string) => fromFiles.has(key);
  const countsLow = options.summary || options.reorder;
  const restoring = options.restoreRollback !== undefined;

  if (saved("low-threshold") && !countsLow) delete options.lowThreshold;
  if (!options.apply) {
    if (saved("rollback-dir")) delete options.rollbackDir;
    if (saved("no-rollback")) options.noRollback = false;
  }
  if (restoring) {
    for (const source of options.inputs.keys())
      if (saved(SOURCE_KEYS[source])) options.inputs.delete(source);
    if (saved("empty")) options.empty = [];
    if (saved("export-csv")) delete options.exportCsv;
  }

  const tooFew = inventoryCount(options) < 2;
  if (saved("cleanup") && (restoring || countsLow)) options.cleanup = false;
  if (saved("cleanup-report") && (restoring || countsLow)) options.cleanupReport = false;
  if (saved("reference") && (restoring || countsLow || tooFew)) delete options.reference;
  if (saved("reference-report") && (restoring || countsLow)) delete options.referenceReport;
  if (!options.cleanup && !options.cleanupReport) delete options.cleanupRules;
  if (saved("fail-on-mismatch") && !options.reference && !options.referenceReport)
    options.failOnMismatch = false;

  const reportOnly = isInventoryReportOnly(options);
  const plansNothing = restoring || reportOnly || tooFew;
  const canExport = [...options.inputs.keys(), ...options.empty].some((source) =>
    WRITABLE_SOURCE_IDS.includes(source as WritableSourceId),
  );
  if (
    saved("output-dir") &&
    (restoring || reportOnly || (tooFew && !options.cleanup) || !canExport)
  )
    delete options.outputDir;
  if (saved("create-in"))
    options.createIn = plansNothing
      ? []
      : options.createIn.filter((source) => isLoaded(options, source));
  if (saved("resolve"))
    options.resolves = plansNothing
      ? []
      : options.resolves.filter(([, source]) => isLoaded(options, source));
  for (const key of ["confirm", "reject"] as const)
    if (saved(key))
      options[key] = plansNothing
        ? []
        : options[key].filter((pair) =>
            pairArg(pair)
              .split("|")
              .every((record) => isLoaded(options, record.split(":")[0] as SourceId)),
          );
}

export function validateOptions(options: Options): void {
  const {
    inputs,
    empty,
    resolves,
    createIn,
    confirm,
    reject,
    spoolmanUrl,
    spoolmanToken,
    filamentdbUrl,
    filamentdbToken,
    filamentDbUrl,
    filamentDbToken,
    bambuddyUrl,
    bambuddyToken,
    printstudioUrl,
    printstudioOperator,
    filadexUrl,
    filadexUser,
    apply,
    outputDir,
    exportCsv,
    summary,
    reorder,
    cleanup,
    cleanupReport,
    reference,
    referenceReport,
    failOnMismatch,
    restoreRollback,
    noRollback,
    rollbackDir,
    saveConfig,
    lowThreshold,
    watch,
    quiet,
    interactive,
    json,
  } = options;
  if (spoolmanUrl && inputs.has("spoolman"))
    throw new Error("Use either --spoolman-url or --spoolman <file>, not both.");
  if (spoolmanToken && !spoolmanUrl) throw new Error("--spoolman-token requires --spoolman-url.");
  if (filamentdbUrl && inputs.has("filamentdb"))
    throw new Error("Use either --filamentdb-url or --filamentdb <file>, not both.");
  if (filamentdbToken && !filamentdbUrl)
    throw new Error("--filamentdb-token requires --filamentdb-url.");
  if (filamentDbUrl && inputs.has("filamentDbApp"))
    throw new Error("Use either --filament-db-url or --filament-db <file>, not both.");
  if (filamentDbToken && !filamentDbUrl)
    throw new Error("--filament-db-token requires --filament-db-url.");
  if (bambuddyUrl && inputs.has("bambuddy"))
    throw new Error("Use either --bambuddy-url or --bambuddy <file>, not both.");
  if (bambuddyToken && !bambuddyUrl) throw new Error("--bambuddy-token requires --bambuddy-url.");
  if (printstudioUrl && inputs.has("printstudio"))
    throw new Error("Use either --printstudio-url or --printstudio <file>, not both.");
  if (printstudioOperator && !printstudioUrl)
    throw new Error("--printstudio-operator requires --printstudio-url.");
  if (filadexUrl && inputs.has("filadex"))
    throw new Error("Use either --filadex-url or --filadex <file>, not both.");
  if (!!filadexUrl !== !!filadexUser)
    throw new Error("--filadex-url and --filadex-user must be used together.");
  for (const [flag, url] of [
    ["--spoolman-url", spoolmanUrl],
    ["--filamentdb-url", filamentdbUrl],
    ["--filament-db-url", filamentDbUrl],
    ["--bambuddy-url", bambuddyUrl],
    ["--printstudio-url", printstudioUrl],
    ["--filadex-url", filadexUrl],
  ] as const) {
    if (!url) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`${flag} must be a valid http:// or https:// URL.`);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      throw new Error(`${flag} must use http:// or https://.`);
    const credential = urlCredential(parsed);
    if (credential)
      throw new Error(
        `${flag} cannot include credentials in the URL (${credential}). Pass a token flag or environment variable instead.`,
      );
  }
  if (
    apply &&
    !spoolmanUrl &&
    !filamentdbUrl &&
    !filamentDbUrl &&
    !bambuddyUrl &&
    !printstudioUrl &&
    !filadexUrl
  )
    throw new Error(
      "--apply requires --spoolman-url, --filamentdb-url, --filament-db-url, --bambuddy-url, --printstudio-url, or --filadex-url; file inputs are never written to a service.",
    );
  for (const source of empty)
    if (
      inputs.has(source) ||
      (source === "spoolman" && spoolmanUrl) ||
      (source === "filamentdb" && filamentdbUrl) ||
      (source === "filamentDbApp" && filamentDbUrl) ||
      (source === "bambuddy" && bambuddyUrl) ||
      (source === "printstudio" && printstudioUrl) ||
      (source === "filadex" && filadexUrl)
    )
      throw new Error(`Use either --empty ${source} or a file/API input for ${source}, not both.`);
  const inventories = inventoryCount(options);
  if (quiet && !watch)
    throw new Error(
      "--quiet only applies with --watch, where it hides runs that print the same thing.",
    );
  if (interactive) {
    if (json) throw new Error("--interactive cannot be combined with --json or --format json.");
    if (watch) throw new Error("--interactive cannot be combined with --watch.");
    if (isInventoryReportOnly(options))
      throw new Error("--interactive cannot be combined with report-only options.");
    if (restoreRollback)
      throw new Error("--interactive cannot be combined with --restore-rollback.");
  }
  if (watch) {
    if (apply)
      throw new Error(
        "--watch cannot be combined with --apply: writing to a service on every file change is too easy to do by accident. Run --apply once, on its own.",
      );
    if (
      spoolmanUrl ||
      filamentdbUrl ||
      filamentDbUrl ||
      bambuddyUrl ||
      printstudioUrl ||
      filadexUrl
    )
      throw new Error("--watch only watches files, so it cannot be used with --*-url inventories.");
    if (!inputs.size) throw new Error("--watch needs at least one file input to watch.");
  }
  const changeOptions = [
    apply && "--apply",
    outputDir && "--output-dir",
    createIn.length && "--create-in",
    resolves.length && "--resolve",
    confirm.length && "--confirm",
    reject.length && "--reject",
  ].filter(Boolean);
  const countsLow = summary || reorder;
  if ((cleanup || cleanupReport) && countsLow)
    throw new Error(
      `--${cleanup ? "cleanup" : "cleanup-report"} cannot be combined with --summary or --reorder, which only report what is loaded.`,
    );
  if ((reference || referenceReport) && countsLow)
    throw new Error(
      `--${reference ? "reference" : "reference-report"} cannot be combined with --summary or --reorder, which only report what is loaded.`,
    );
  if (failOnMismatch && !reference && !referenceReport && !saveConfig)
    throw new Error(
      "--fail-on-mismatch needs a reference file to check against. Add --reference <file> or --reference-report <file>.",
    );
  if (restoreRollback) {
    const others = [
      inputs.size && "an inventory file",
      empty.length && "--empty",
      summary && "--summary",
      reorder && "--reorder",
      cleanup && "--cleanup",
      cleanupReport && "--cleanup-report",
      reference && "--reference",
      referenceReport && "--reference-report",
      outputDir && "--output-dir",
      exportCsv && "--export-csv",
      watch && "--watch",
      saveConfig && "--save-config",
      ...changeOptions.filter((option) => option !== "--apply"),
    ].filter(Boolean);
    if (others.length)
      throw new Error(
        `--restore-rollback puts back one service's values, so it cannot be combined with ${others.join(", ")}.`,
      );
    if (
      !spoolmanUrl &&
      !filamentdbUrl &&
      !filamentDbUrl &&
      !bambuddyUrl &&
      !printstudioUrl &&
      !filadexUrl
    )
      throw new Error(
        "--restore-rollback needs the connection of the service it restores: --spoolman-url, --filamentdb-url, --filament-db-url, --bambuddy-url, --printstudio-url, or --filadex-url.",
      );
    return;
  }
  if ((noRollback || rollbackDir) && !apply && !saveConfig)
    throw new Error(
      `${noRollback ? "--no-rollback" : "--rollback-dir"} applies to --apply, the only time SpoolSync writes to a service.`,
    );
  // `--cleanup-report` alone only lists proposals; with `--cleanup` it adds them to the comparison.
  const cleanupOnly = cleanupReport && !cleanup;
  // The same for `--reference-report` and `--reference`.
  const reportOnly = isInventoryReportOnly(options);
  if (saveConfig && (apply || watch || summary || reorder || exportCsv))
    throw new Error(
      "--save-config only saves defaults, so it cannot be combined with --apply, --watch, --summary, --reorder, or --export-csv.",
    );
  if (lowThreshold !== undefined && !countsLow && !saveConfig)
    throw new Error(
      "--low-threshold applies to --summary and --reorder, the reports that count low spools.",
    );
  if (reportOnly && changeOptions.length)
    throw new Error(
      `--${summary ? "summary" : reorder ? "reorder" : cleanupOnly ? "cleanup-report" : "reference-report"} only reports what is loaded, so it cannot be combined with ${changeOptions.join(", ")}.`,
    );
  if (reference && inventories < 2 && !saveConfig)
    throw new Error(
      "--reference adds changes to the plan between inventories, so it needs at least two. Use --reference-report to list the matches for a single inventory.",
    );
  // Saving defaults does not run a comparison, so it needs no inventories at all.
  if (inventories < 2 && !saveConfig) {
    if (!(exportCsv || reportOnly || cleanup))
      throw new Error(
        "Provide at least two inventories to compare, for example --spoolman <file> --spoolio <file>. With a single inventory, use --summary to see what it holds, --reorder for what is running low, or --export-csv <file> to export it.",
      );
    if (inventories < 1) throw new Error("Provide at least one inventory to report on or export.");
    const unsupportedSingleInventoryChanges = changeOptions.filter(
      (option) => !(cleanup && (option === "--apply" || option === "--output-dir")),
    );
    if (unsupportedSingleInventoryChanges.length)
      throw new Error(
        `With a single inventory, comparing and resolving need at least two inventories; remove ${unsupportedSingleInventoryChanges.join(", ")}.`,
      );
  }
  // Saving defaults runs nothing, so the checks that tie options to loaded inventories do not apply.
  if (saveConfig) return;
  if (
    outputDir &&
    ![...inputs.keys(), ...empty].some((source) =>
      WRITABLE_SOURCE_IDS.includes(source as WritableSourceId),
    )
  )
    throw new Error(
      "--output-dir requires a writable file input or --empty target. Use --apply to write to a directly loaded inventory.",
    );
  for (const source of createIn)
    if (!isLoaded(options, source))
      throw new Error(`--create-in ${source} requires --${SOURCE_KEYS[source]} input`);
  for (const [field, source] of resolves)
    if (!isLoaded(options, source))
      throw new Error(`--resolve ${field}=${source} requires --${SOURCE_KEYS[source]} input`);
  const confirmed = confirm.map(pairArg);
  const rejected = new Set(reject.map(pairArg));
  for (const pair of confirmed)
    if (rejected.has(pair)) throw new Error("A pair cannot be both confirmed and rejected.");
  for (const pair of [...confirmed, ...rejected])
    for (const record of splitPairKey(pair) ?? []) {
      const source = record.split(":")[0] as SourceId;
      if (!isLoaded(options, source))
        throw new Error("Match decision requires a loaded " + source + " inventory.");
    }
}
