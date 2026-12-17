import { parseRuleSelection, type CleanupRuleId } from "@spoolsync/core/core/cleanup";
import {
  COMPARABLE_FIELDS,
  SOURCE_IDS,
  WRITABLE_SOURCE_IDS,
  type ComparableField,
  type SourceId,
  type WritableSourceId,
} from "@spoolsync/core/core/model";
import {
  isLowStockPercent,
  MAX_LOW_STOCK_PERCENT,
  MIN_LOW_STOCK_PERCENT,
} from "@spoolsync/core/core/stock";

import { COMPLETION_SHELLS, completionScript, isCompletionShell } from "./completion";
import { expandConfig, type ConfigSettings } from "./config";
import { help } from "./help";
import { OUTPUT_FORMATS, type OutputFormat } from "./json-report";
import type { Options } from "./options";
import { closestOption } from "./suggest";
import { dropUnusableDefaults, validateOptions } from "./validate-options";

const sourceFlags: Record<string, SourceId> = {
  "--spoolman": "spoolman",
  "--spoolstock": "spoolstock",
  "--spoolio": "spoolio",
  "--tigertag": "tigertag",
  "--three-dfp": "threeDfp",
  "--3dfp": "threeDfp",
  "--bambuddy": "bambuddy",
  "--printstudio": "printstudio",
  "--filameter": "filameter",
  "--filadex": "filadex",
  "--filamentdb": "filamentdb",
  "--filament-db": "filamentDbApp",
  "--spoolmaster": "spoolmaster",
  "--spoolhoarder": "spoolhoarder",
  "--spool-hoarder": "spoolhoarder",
  "--spool": "spoolapp",
  "--spoolkeep": "spoolkeep",
};

/** The command-line flag that selects a source, for pointing a user at the right one. */
export function sourceFlag(source: SourceId): string | undefined {
  return Object.entries(sourceFlags).find(([, id]) => id === source)?.[0];
}

export const KNOWN_OPTIONS: readonly string[] = [
  "--help",
  "--version",
  "--resolve",
  "--confirm",
  "--reject",
  "--create-in",
  "--empty",
  "--output-dir",
  "--export-csv",
  "--config",
  "--completion",
  "--low-threshold",
  "--save-config",
  "--clear-config",
  "--config-path",
  "--show-config",
  "--export-settings",
  "--import-settings",
  "--no-user-config",
  "--summary",
  "--reorder",
  "--cleanup",
  "--cleanup-report",
  "--reference",
  "--reference-report",
  "--fail-on-mismatch",
  "--rollback-dir",
  "--no-rollback",
  "--restore-rollback",
  "--watch",
  "--quiet",
  "--interactive",
  "--apply",
  "--json",
  "--format",
  "--spoolman-url",
  "--spoolman-token",
  "--filamentdb-url",
  "--filamentdb-token",
  "--filament-db-url",
  "--filament-db-token",
  "--bambuddy-url",
  "--bambuddy-token",
  "--printstudio-url",
  "--printstudio-operator",
  "--filadex-url",
  "--filadex-user",
  ...Object.keys(sourceFlags),
];

const SINGLETON_FLAGS: string[] = [
  "--cleanup",
  "--cleanup-report",
  "--reference",
  "--reference-report",
  "--rollback-dir",
  "--restore-rollback",
  "--output-dir",
  "--low-threshold",
  "--export-csv",
  "--format",
  "--spoolman-url",
  "--spoolman-token",
  "--filamentdb-url",
  "--filamentdb-token",
  "--filament-db-url",
  "--filament-db-token",
  "--bambuddy-url",
  "--bambuddy-token",
  "--printstudio-url",
  "--printstudio-operator",
  "--filadex-url",
  "--filadex-user",
];

export function parseArgs(argv: string[], settings?: ConfigSettings): Options {
  const fromFiles = new Set<string>();
  const args = expandConfig(argv, undefined, {
    ...settings,
    trace(entry) {
      settings?.trace?.(entry);
      if (entry.layer !== "command line") fromFiles.add(entry.option.slice(2).split("=")[0]!);
    },
  });
  const inputs = new Map<SourceId, string>();
  const empty: WritableSourceId[] = [];
  const resolves: Array<[ComparableField, SourceId]> = [];
  const createIn: WritableSourceId[] = [];
  const confirm: string[] = [];
  const reject: string[] = [];
  let outputDir: string | undefined;
  let exportCsv: string | undefined;
  let spoolmanUrl: string | undefined;
  let spoolmanToken: string | undefined;
  let filamentdbUrl: string | undefined;
  let filamentdbToken: string | undefined;
  let filamentDbUrl: string | undefined;
  let filamentDbToken: string | undefined;
  let bambuddyUrl: string | undefined;
  let bambuddyToken: string | undefined;
  let printstudioUrl: string | undefined;
  let printstudioOperator: string | undefined;
  let filadexUrl: string | undefined;
  let filadexUser: string | undefined;
  let apply = false;
  let summary = false;
  let reorder = false;
  let cleanup = false;
  let cleanupReport = false;
  let cleanupRules: CleanupRuleId[] | undefined;
  let failOnMismatch = false;
  let rollbackDir: string | undefined;
  let noRollback = false;
  let restoreRollback: string | undefined;
  let reference: string | undefined;
  let referenceReport: string | undefined;
  let saveConfig = false;
  let lowThreshold: number | undefined;
  let watch = false;
  let quiet = false;
  let interactive = false;
  let json = false;
  let format: OutputFormat | undefined;
  const singletonFlags = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const raw = args[i]!;
    const separator = raw.startsWith("--") ? raw.indexOf("=") : -1;
    const arg = separator > 0 ? raw.slice(0, separator) : raw;
    const inline = separator > 0 ? raw.slice(separator + 1) : undefined;
    if (
      inline !== undefined &&
      !Object.hasOwn(sourceFlags, arg) &&
      ![
        "--resolve",
        "--confirm",
        "--reject",
        "--create-in",
        "--empty",
        "--completion",
        ...SINGLETON_FLAGS,
      ].includes(arg)
    )
      throw new Error("Unknown option: " + raw);
    const value = (flag: string) => {
      const next = inline ?? args[i + 1];
      if (!next || (inline === undefined && next.startsWith("-")))
        throw new Error(flag + " requires a value");
      if (inline === undefined) i++;
      return next;
    };
    if (SINGLETON_FLAGS.includes(arg)) {
      if (singletonFlags.has(arg)) throw new Error(`${arg} may only be provided once`);
      singletonFlags.add(arg);
    }
    if (arg === "--completion") {
      const shell = value(arg);
      if (!isCompletionShell(shell))
        throw new Error(
          `Unknown shell "${shell}". Choose one of: ${COMPLETION_SHELLS.join(", ")}.`,
        );
      process.stdout.write(completionScript(shell));
      process.exit(0);
    }
    if (arg === "--help" || arg === "-h") {
      help();
      process.exit(0);
    }
    if (Object.hasOwn(sourceFlags, arg)) {
      const source = sourceFlags[arg]!;
      if (inputs.has(source)) throw new Error(`${arg} may only be provided once`);
      inputs.set(source, value(arg));
    } else if (arg === "--resolve") {
      const [field, source, ...extra] = value(arg).split("=");
      if (
        extra.length ||
        !COMPARABLE_FIELDS.includes(field as ComparableField) ||
        !SOURCE_IDS.includes(source as SourceId)
      ) {
        throw new Error(`Invalid resolution. Expected field=source, such as material=spoolman.`);
      }
      const previous = resolves.find(([candidate]) => candidate === field);
      if (previous && previous[1] !== source)
        throw new Error(
          `Conflicting resolutions for ${field}: ${previous[1]} and ${source}. Choose one source per field.`,
        );
      if (!previous) resolves.push([field as ComparableField, source as SourceId]);
    } else if (arg === "--confirm" || arg === "--reject") {
      (arg === "--confirm" ? confirm : reject).push(value(arg));
    } else if (arg === "--create-in" || arg === "--empty") {
      const targets = arg === "--empty" ? empty : createIn;
      for (const source of value(arg).split(",")) {
        if (!SOURCE_IDS.includes(source as SourceId))
          throw new Error(`Unknown source in ${arg}: ${source}`);
        if (!WRITABLE_SOURCE_IDS.includes(source as WritableSourceId))
          throw new Error(`${source} is read-only and cannot be a ${arg} target.`);
        if (!targets.includes(source as WritableSourceId)) targets.push(source as WritableSourceId);
      }
    } else if (arg === "--output-dir") {
      outputDir = value(arg);
    } else if (arg === "--export-csv") {
      exportCsv = value(arg);
    } else if (arg === "--spoolman-url") {
      spoolmanUrl = value(arg);
    } else if (arg === "--spoolman-token") {
      spoolmanToken = value(arg);
    } else if (arg === "--filamentdb-url") {
      filamentdbUrl = value(arg);
    } else if (arg === "--filamentdb-token") {
      filamentdbToken = value(arg);
    } else if (arg === "--filament-db-url") {
      filamentDbUrl = value(arg);
    } else if (arg === "--filament-db-token") {
      filamentDbToken = value(arg);
    } else if (arg === "--bambuddy-url") {
      bambuddyUrl = value(arg);
    } else if (arg === "--bambuddy-token") {
      bambuddyToken = value(arg);
    } else if (arg === "--printstudio-url") {
      printstudioUrl = value(arg);
    } else if (arg === "--printstudio-operator") {
      printstudioOperator = value(arg);
    } else if (arg === "--filadex-url") {
      filadexUrl = value(arg);
    } else if (arg === "--filadex-user") {
      filadexUser = value(arg);
    } else if (arg === "--apply") {
      apply = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--format") {
      const text = value(arg);
      if (!OUTPUT_FORMATS.includes(text as OutputFormat))
        throw new Error(`Unknown format "${text}". Choose one of: ${OUTPUT_FORMATS.join(", ")}.`);
      format = text as OutputFormat;
    } else if (arg === "--summary") {
      summary = true;
    } else if (arg === "--reorder") {
      reorder = true;
    } else if (arg === "--cleanup" || arg === "--cleanup-report") {
      if (arg === "--cleanup") cleanup = true;
      else cleanupReport = true;
      if (inline !== undefined) {
        const selection = parseRuleSelection(inline);
        if (!selection.ok) throw new Error(`${arg}: ${selection.error}`);
        if (
          cleanupRules &&
          (cleanupRules.length !== selection.enabled.length ||
            cleanupRules.some((rule, index) => rule !== selection.enabled[index]))
        )
          throw new Error(
            "--cleanup and --cleanup-report name different rules (from the command line, --config, or saved settings). Give the rules once, or name the same ones.",
          );
        cleanupRules = selection.enabled;
      }
    } else if (arg === "--reference") {
      reference = value(arg);
    } else if (arg === "--reference-report") {
      referenceReport = value(arg);
    } else if (arg === "--rollback-dir") {
      rollbackDir = value(arg);
    } else if (arg === "--no-rollback") {
      noRollback = true;
    } else if (arg === "--restore-rollback") {
      restoreRollback = value(arg);
    } else if (arg === "--fail-on-mismatch") {
      failOnMismatch = true;
    } else if (arg === "--save-config") {
      saveConfig = true;
    } else if (arg === "--low-threshold") {
      const text = value(arg);
      const percent = /^\d+$/.test(text) ? Number(text) : Number.NaN;
      if (!isLowStockPercent(percent))
        throw new Error(
          `--low-threshold must be a whole number of percent from ${MIN_LOW_STOCK_PERCENT} to ${MAX_LOW_STOCK_PERCENT}, such as 20. Got "${text}".`,
        );
      lowThreshold = percent;
    } else if (arg === "--watch") {
      watch = true;
    } else if (arg === "--quiet") {
      quiet = true;
    } else if (arg === "--interactive" || arg === "-i") {
      interactive = true;
    } else {
      const suggestion = closestOption(arg, KNOWN_OPTIONS);
      throw new Error(`Unknown option: ${arg}${suggestion ? `. Did you mean ${suggestion}?` : ""}`);
    }
  }
  if (json && format === "text")
    throw new Error("--json prints JSON, so it cannot be combined with --format text.");
  json = json || format === "json";
  if (reference !== undefined && referenceReport !== undefined && reference !== referenceReport)
    throw new Error(
      "--reference and --reference-report name different files. Give the file once, or name the same one.",
    );
  const options: Options = {
    inputs,
    empty,
    resolves,
    createIn,
    confirm,
    reject,
    ...(spoolmanUrl ? { spoolmanUrl } : {}),
    ...(spoolmanToken ? { spoolmanToken } : {}),
    ...(filamentdbUrl ? { filamentdbUrl } : {}),
    ...(filamentdbToken ? { filamentdbToken } : {}),
    ...(filamentDbUrl ? { filamentDbUrl } : {}),
    ...(filamentDbToken ? { filamentDbToken } : {}),
    ...(bambuddyUrl ? { bambuddyUrl } : {}),
    ...(bambuddyToken ? { bambuddyToken } : {}),
    ...(printstudioUrl ? { printstudioUrl } : {}),
    ...(printstudioOperator ? { printstudioOperator } : {}),
    ...(filadexUrl ? { filadexUrl } : {}),
    ...(filadexUser ? { filadexUser } : {}),
    apply,
    summary,
    reorder,
    cleanup,
    cleanupReport,
    ...(cleanupRules ? { cleanupRules } : {}),
    ...(reference ? { reference } : {}),
    ...(referenceReport ? { referenceReport } : {}),
    failOnMismatch,
    noRollback,
    ...(rollbackDir ? { rollbackDir } : {}),
    ...(restoreRollback ? { restoreRollback } : {}),
    saveConfig,
    ...(lowThreshold !== undefined ? { lowThreshold } : {}),
    watch,
    quiet,
    ...(interactive ? { interactive } : {}),
    ...(outputDir ? { outputDir } : {}),
    ...(exportCsv ? { exportCsv } : {}),
    json,
  };
  dropUnusableDefaults(options, fromFiles);
  validateOptions(options);
  return options;
}
