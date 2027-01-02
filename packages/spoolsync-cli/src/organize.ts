/**
 * `spoolsync organize`: a terminal version of the web app's flashcards. Answers go to a progress
 * file that the web app can import; the inventory changes only with `--write-locations --apply`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { emitKeypressEvents } from "node:readline";

import { ApplyReloadError } from "@spoolsync/core/apply";
import { isWritableSource, type ApplyLogEntry } from "@spoolsync/core/core/model";
import {
  addStorage,
  applyStorageTemplate,
  ARRANGE_STRATEGIES,
  arrangeOrganizeSpools,
  STORAGE_TEMPLATES,
  clearOrganizeDecision,
  decideOrganizeCard,
  defaultOrganizeState,
  emptyStorage,
  findOrganizeCards,
  formatOrganizeMoves,
  organizeCards,
  organizeShelves,
  organizeSummary,
  parseOrganizePlan,
  parseOrganizeState,
  renameStorage,
  saveStorageType,
  storageTypes,
  planOrganizeLocations,
  serializeOrganizePlan,
  serializeOrganizeState,
  formatShelfLabelsHtml,
  type ArrangeStrategy,
  type OrganizeCard,
  type OrganizeState,
  type StorageType,
} from "@spoolsync/core/workflow";

import { parseArgs } from "./args";
import { ExecutionError } from "./execution";
import { explicitConfigPath } from "./flag-positions";
import { loadInputs } from "./inputs";
import { REPORT_SCHEMA_VERSION, type OrganizeReport } from "./json-report";
import type { Options } from "./options";
import { applyResults, createPalette } from "./presentation";
import { saveRollbackBeforeWrite } from "./rollback";
import { defaultDependencies, type CliDependencies, type CliOutput } from "./runtime";
import type { RemoteService } from "./services";
import { userConfigPath, writeTextAtomic } from "./user-config";

export interface OrganizeOptions {
  plan?: string;
  exportPlan?: string;
  exportMoves?: string;
  exportLabels?: string;
  progress: string;
  find?: string;
  missing: boolean;
  map: boolean;
  arrange: boolean;
  strategy?: ArrangeStrategy;
  dryMaterials?: string[];
  skipEmpty: boolean;
  rearrangeAll: boolean;
  types: boolean;
  addType?: string;
  addStorage?: string;
  renameStorage?: string;
  emptyStorage?: string;
  template?: string;
  reset: boolean;
  writeLocations: boolean;
  apply: boolean;
  rollbackDir?: string;
  /** Arguments left for the usual inventory inputs. */
  rest: string[];
}

export interface OrganizeDependencies {
  cli: CliDependencies;
  writeText: (file: string, text: string) => Promise<void>;
  /** Resolves with the next key: `right`, `left`, `down`, `up` or the typed character. */
  readKey: () => Promise<string>;
  interactive: boolean;
}

export const ORGANIZE_HELP = `Usage: spoolsync organize <inventory input> [options]

Go through your spools as flashcards and record whether each one is where it belongs.
The inventory is only read unless you add --write-locations --apply. Inputs are the usual ones, such as --spoolman <file>
or --spoolman-url <url>.

  --plan <file>       CSV with ID and Location columns saying where spools belong
  --export-plan <file>  Write the current storage plan as a CSV
  --export-moves <file>  Write planned spool moves as a plain-text checklist
  --export-labels <file>  Write printable HTML shelf labels
  --progress <file>   Answers file, shared with the web app (default: beside your settings)
  --find <words>      Show where matching spools are, without starting the cards
  --missing           List the spools marked not available
  --map               Print each shelf slot by slot
  --template <id>     Replace your storage with a starting point:
                      ${STORAGE_TEMPLATES.map((item) => item.id).join(", ")}
  --arrange           Plan every spool into your storage by material and color
  --strategy <${ARRANGE_STRATEGIES.join("|")}>
                      With --arrange, choose how spools are ordered (default: material-color)
  --dry-materials <list>
                      Comma-separated material families to route to dryboxes first (e.g. PETG,ABS)
  --skip-empty        With --arrange, leave empty spools unplaced
  --rearrange-all     With --arrange, also move spools already confirmed in place
  --types             List the storage types
  --add-type <name,shelf|boxes|bin[,tiers,rows,spools]>
                      Define your own storage type (spools: per row, the box count, or what a bin holds)
  --add-storage <name,type>
                      Add a storage unit of that type, or resize the one so named
  --rename-storage <old,new>
                      Rename a storage unit and update planned locations inside it
  --empty-storage <name>
                      Unplace every spool currently assigned to that storage unit
  --reset             Forget earlier answers
  --write-locations   Preview saving locations of in-place spools to the inventory
  --apply             With --write-locations, write them (a rollback file is saved first)
  --rollback-dir <dir>  Where to save that rollback file
  --json             Print a JSON report for non-interactive actions

Keys: right or y = in place, left or n = not available, down or s = skip,
u = undo, q = quit. Every answer is saved as you go.`;

export function parseOrganizeArgs(
  args: readonly string[],
  defaultProgress: string,
): OrganizeOptions {
  const options: OrganizeOptions = {
    progress: defaultProgress,
    missing: false,
    map: false,
    arrange: false,
    skipEmpty: false,
    rearrangeAll: false,
    types: false,
    reset: false,
    writeLocations: false,
    apply: false,
    rest: [],
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const readValue = (): string => {
      const value = eq > 0 ? arg.slice(eq + 1) : args[++i];
      if (!value || (eq <= 0 && value.startsWith("-"))) {
        throw new Error(`${flag} needs a value.`);
      }
      return value;
    };
    if (flag === "--add-type" || flag === "--add-storage" || flag === "--rename-storage") {
      options[
        flag === "--add-type"
          ? "addType"
          : flag === "--add-storage"
            ? "addStorage"
            : "renameStorage"
      ] = readValue();
    } else if (flag === "--empty-storage") {
      options.emptyStorage = readValue();
    } else if (flag === "--template") {
      options.template = readValue();
    } else if (flag === "--strategy") {
      const value = readValue();
      if (!(ARRANGE_STRATEGIES as readonly string[]).includes(value))
        throw new Error(`--strategy must be one of: ${ARRANGE_STRATEGIES.join(", ")}.`);
      options.strategy = value as ArrangeStrategy;
    } else if (flag === "--dry-materials") {
      options.dryMaterials = [
        ...new Set(
          readValue()
            .split(",")
            .map((item) => item.trim().toUpperCase())
            .filter(Boolean),
        ),
      ];
    } else if (arg === "--arrange") options.arrange = true;
    else if (arg === "--skip-empty") options.skipEmpty = true;
    else if (arg === "--rearrange-all") options.rearrangeAll = true;
    else if (arg === "--types") options.types = true;
    else if (flag === "--rollback-dir") {
      options.rollbackDir = readValue();
    } else if (flag === "--export-plan") {
      options.exportPlan = readValue();
    } else if (flag === "--export-moves") {
      options.exportMoves = readValue();
    } else if (flag === "--export-labels") {
      options.exportLabels = readValue();
    } else if (flag === "--plan" || flag === "--progress" || flag === "--find") {
      options[flag.slice(2) as "plan" | "progress" | "find"] = readValue();
    } else if (arg === "--missing") options.missing = true;
    else if (arg === "--map") options.map = true;
    else if (arg === "--reset") options.reset = true;
    else if (arg === "--write-locations") options.writeLocations = true;
    else if (arg === "--apply") options.apply = true;
    else if (["--output-dir", "--export-csv", "--watch", "--no-rollback"].includes(flag))
      throw new Error(`organize does not support ${flag}.`);
    else options.rest.push(arg);
  }
  if (options.apply && !options.writeLocations)
    throw new Error("--apply only writes locations; add --write-locations.");
  if (options.arrange && options.writeLocations)
    throw new Error(
      "--arrange plans new places and --write-locations writes confirmed ones; run them separately.",
    );
  return options;
}

function terminalKey(): Promise<string> {
  return new Promise((resolve) => {
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.once(
      "keypress",
      (text: string | undefined, key: { name?: string; ctrl?: boolean }) => {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        if (key.ctrl && key.name === "c") resolve("q");
        else resolve(key.name ?? text ?? "");
      },
    );
  });
}

function describe(card: OrganizeCard): string {
  const { spool } = card;
  return [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || "Unnamed spool";
}

const line = (card: OrganizeCard): string =>
  `#${card.spool.sourceId}  ${describe(card)}  →  ${card.target || "no location"}${card.status === "pending" ? "" : `  [${card.status === "missing" ? "not available" : "in place"}]`}`;

async function readOptional(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function parseStorageType(value: string): StorageType {
  const [name = "", arrangement = "", tiers = "1", rows = "1", slots = "1"] = value
    .split(",")
    .map((part) => part.trim());
  return {
    name,
    arrangement: arrangement as StorageType["arrangement"],
    tiers: Number(tiers),
    rows: Number(rows),
    slots: Number(slots),
  };
}

function addNamedStorage(state: OrganizeState, value: string): OrganizeState {
  const comma = value.lastIndexOf(",");
  const wanted = value
    .slice(comma + 1)
    .trim()
    .toLowerCase();
  const type = storageTypes(state).find((item) => item.name.toLowerCase() === wanted);
  if (comma < 1 || !type)
    throw new Error("Use --add-storage <name,type>; --types lists the storage types.");
  return addStorage(state, value.slice(0, comma), type);
}

async function writeLocations(
  options: OrganizeOptions,
  inputs: Options,
  state: OrganizeState,
  loaded: Awaited<ReturnType<typeof loadInputs>>["loaded"],
  services: readonly RemoteService[],
  output: CliOutput,
  dependencies: CliDependencies,
): Promise<void> {
  const plan = planOrganizeLocations([...loaded.values()], state);
  let total = 0;
  // Kept across services so a later failure still names every file saved and write already made.
  const rollbackFiles: string[] = [];
  const log: ApplyLogEntry[] = [];
  for (const [source, changes] of plan) {
    if (!changes.length) continue;
    total += changes.length;
    const service = services.find((item) => item.source === source);
    const label = service?.label ?? source;
    output.log(
      `${label}: ${changes.length} location ${changes.length === 1 ? "change" : "changes"}`,
    );
    for (const change of changes) {
      if (change.kind !== "update") continue;
      for (const item of change.changes)
        output.log(`  #${change.spool.sourceId}  ${item.from || "(none)"} -> ${item.to}`);
    }
    if (!options.apply) continue;
    if (!service?.apply || !isWritableSource(source)) {
      output.log(`  Not written: ${label} was loaded from a file. Load it by URL to write.`);
      continue;
    }
    let file: string | undefined;
    try {
      file = await saveRollbackBeforeWrite(
        source,
        label,
        changes,
        { ...inputs, rollbackDir: options.rollbackDir, noRollback: false },
        dependencies,
      );
    } catch (error) {
      throw new ExecutionError(error, log.length ? log : undefined, [], undefined, rollbackFiles);
    }
    if (file) {
      rollbackFiles.push(file);
      output.log(`Saved rollback file ${file}`);
    }
    let applied;
    try {
      applied = await service.apply(changes, (done, count) =>
        output.error(`Writing ${label} locations: ${done}/${count}`),
      );
    } catch (error) {
      throw new ExecutionError(
        error,
        [...log, ...(error instanceof ApplyReloadError ? error.log : [])],
        [],
        undefined,
        rollbackFiles,
      );
    }
    log.push(...applied);
    output.log(applyResults(applied));
    if (applied.some((entry) => !entry.ok)) output.setExitCode(1);
  }
  if (!total) output.log("No locations to write: in-place spools already match the inventory.");
  else if (!options.apply) output.log("Dry run only. Add --apply to write these locations.");
}

export async function runOrganize(
  args: readonly string[],
  output: CliOutput,
  dependencies: OrganizeDependencies = {
    cli: defaultDependencies,
    writeText: writeTextAtomic,
    readKey: terminalKey,
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  },
): Promise<void> {
  if (args.includes("--help") || args.includes("-h")) {
    output.log(ORGANIZE_HELP);
    return;
  }
  const settings = userConfigPath();
  const options = parseOrganizeArgs(args, path.join(path.dirname(settings), "organize.json"));
  // `--summary` lets the shared parser accept a single inventory.
  const inputs = parseArgs([...options.rest, "--summary"], {
    userConfig: { path: settings },
    onNote: (message) => output.error(message),
  });
  if (!inputs.json) {
    await runOrganizeWorkflow(options, inputs, settings, output, dependencies);
    return;
  }
  const lines: string[] = [];
  await runOrganizeWorkflow(
    options,
    inputs,
    settings,
    { ...output, isTTY: false, log: (...values) => lines.push(values.join(" ")) },
    { ...dependencies, interactive: false },
  );
  const report: OrganizeReport = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    report: "organize",
    lines,
  };
  output.log(JSON.stringify(report, null, 2));
}

async function runOrganizeWorkflow(
  options: OrganizeOptions,
  inputs: Options,
  settings: string,
  output: CliOutput,
  dependencies: OrganizeDependencies,
): Promise<void> {
  // Exports and progress must not replace any input file.
  const explicitConfig = explicitConfigPath(options.rest);
  const outputs = [
    options.exportPlan,
    options.exportMoves,
    options.exportLabels,
    options.progress,
  ].filter((file): file is string => file !== undefined);
  await dependencies.cli.validateOutputPaths(
    [
      settings,
      ...(explicitConfig ? [explicitConfig] : []),
      ...inputs.inputs.values(),
      ...(options.plan ? [options.plan] : []),
      ...(inputs.reference ? [inputs.reference] : []),
      ...(inputs.referenceReport ? [inputs.referenceReport] : []),
    ],
    outputs,
  );
  const { loaded, services } = await loadInputs(inputs, dependencies.cli);
  const spools = [...loaded.values()].flatMap((result) => result.spools);

  const saved = await readOptional(options.progress);
  let state: OrganizeState = saved === null ? defaultOrganizeState() : parseOrganizeState(saved);
  if (options.reset) state = { ...state, decisions: {} };
  // The template goes first: the blank slate forgets planned places, but not a plan given now.
  if (options.template) state = applyStorageTemplate(state, options.template);
  if (options.plan)
    state = { ...state, plan: parseOrganizePlan(await dependencies.cli.readText(options.plan)) };
  const save = () => dependencies.writeText(options.progress, serializeOrganizeState(state));
  if (options.addType) state = saveStorageType(state, parseStorageType(options.addType));
  if (options.addStorage) state = addNamedStorage(state, options.addStorage);
  if (options.renameStorage) {
    const [oldName = "", newName = "", ...extra] = options.renameStorage.split(",");
    if (!oldName.trim() || !newName.trim() || extra.length)
      throw new Error("--rename-storage needs old,new names.");
    state = renameStorage(state, oldName.trim(), newName.trim(), organizeCards(spools, state));
  }
  if (options.emptyStorage) {
    state = emptyStorage(state, organizeCards(spools, state), options.emptyStorage.trim());
  }
  if (options.dryMaterials !== undefined) {
    state = { ...state, dryMaterials: options.dryMaterials };
  }
  const setup =
    options.template ||
    options.addType ||
    options.addStorage ||
    options.renameStorage ||
    options.emptyStorage ||
    options.dryMaterials !== undefined;
  if (options.plan || options.reset || setup) await save();
  if (options.types) {
    for (const type of storageTypes(state))
      output.log(
        `${type.name}: ${type.arrangement === "shelf" ? `${type.tiers} tiers x ${type.rows} rows x ${type.slots}` : type.arrangement === "boxes" ? `${type.slots} boxes` : `open bin, holds ${type.slots}`}`,
      );
  }
  const lookup = options.find !== undefined || options.missing;
  // Setting up storage is a task of its own; the cards start on a plain run.
  if (
    (setup || options.types) &&
    !lookup &&
    !options.map &&
    !options.writeLocations &&
    !options.arrange &&
    !options.exportPlan &&
    !options.exportMoves &&
    !options.exportLabels
  )
    return;

  if (options.writeLocations) {
    await writeLocations(options, inputs, state, loaded, services, output, dependencies.cli);
    return;
  }
  const cards = () => organizeCards(spools, state);

  if (options.arrange) {
    const arranged = arrangeOrganizeSpools(state, cards(), {
      skipEmpty: options.skipEmpty,
      keepPlaced: !options.rearrangeAll,
      strategy: options.strategy,
    });
    state = arranged.state;
    await save();
    output.log(
      arranged.unplaced
        ? `Arranged; ${arranged.unplaced} spools did not fit. Add more storage.`
        : "Arranged every spool.",
    );
    if (
      !lookup &&
      !options.map &&
      !options.exportPlan &&
      !options.exportMoves &&
      !options.exportLabels
    )
      return;
  }
  if (options.exportPlan) {
    await dependencies.writeText(options.exportPlan, serializeOrganizePlan(cards()));
    output.log(`Saved storage plan to ${options.exportPlan}`);
    if (!lookup && !options.map && !options.exportMoves && !options.exportLabels) return;
  }
  if (options.exportMoves) {
    const moves = formatOrganizeMoves(cards());
    await dependencies.writeText(options.exportMoves, moves);
    output.log(
      moves
        ? `Saved move checklist to ${options.exportMoves}`
        : `No moves to save; wrote empty checklist to ${options.exportMoves}`,
    );
    if (!lookup && !options.map && !options.exportLabels) return;
  }
  if (options.exportLabels) {
    const currentCards = cards();
    await dependencies.writeText(
      options.exportLabels,
      formatShelfLabelsHtml(
        organizeShelves(currentCards, state.layout, state.lockedSlots, state.unitOrder),
        currentCards,
      ),
    );
    output.log(`Saved shelf labels to ${options.exportLabels}`);
    if (!lookup && !options.map) return;
  }
  const palette = createPalette(Boolean(output.isTTY));
  if (options.map) {
    for (const shelf of organizeShelves(
      cards(),
      state.layout,
      state.lockedSlots,
      state.unitOrder,
    )) {
      output.log(`\n${palette.bold(palette.brand(shelf.unit))}`);
      for (const { tier, slots } of shelf.tiers) {
        if (tier) output.log(`  ${tier}`);
        for (const { slot, cards: items } of slots)
          output.log(
            `    ${slot || "-"}  ${items.map((card) => `#${card.spool.sourceId} ${describe(card)}`).join(" | ") || palette.dim("(empty)")}`,
          );
      }
    }
    return;
  }
  if (lookup) {
    let found = findOrganizeCards(cards(), options.find ?? "");
    if (options.missing) found = found.filter((card) => card.status === "missing");
    for (const card of found) output.log(line(card));
    output.log(palette.dim(`${found.length} ${found.length === 1 ? "spool" : "spools"}`));
    return;
  }
  if (!dependencies.interactive)
    throw new Error("organize needs an interactive terminal. Use --find or --missing in scripts.");

  const skipped = new Set<string>();
  const answered: string[] = [];
  for (;;) {
    const all = cards();
    const card = all.find((item) => item.status === "pending" && !skipped.has(item.key));
    const { placed, missing, total } = organizeSummary(all);
    if (!card) break;
    output.log(
      `\n${palette.dim(`${placed + missing}/${total} checked · ${missing} not available`)}\n${palette.bold(palette.brand(card.target || "No location set"))}\n  #${card.spool.sourceId}  ${palette.bold(describe(card))}${card.spool.colors.length ? `  ${card.spool.colors.map((color) => `#${color}`).join(" ")}` : ""}${card.spool.remainingWeight === null ? "" : `\n  ${Math.round(card.spool.remainingWeight)} g left`}\n${palette.dim("→/y in place · ←/n not available · ↓/s skip · u undo · q quit")}`,
    );
    const key = await dependencies.readKey();
    if (key === "q" || key === "escape") break;
    if (key === "u") {
      const previous = answered.pop();
      if (previous) state = clearOrganizeDecision(state, previous);
      await save();
    } else if (key === "s" || key === "down") skipped.add(card.key);
    else if (key === "y" || key === "right" || key === "n" || key === "left") {
      const status = key === "y" || key === "right" ? "placed" : "missing";
      state = decideOrganizeCard(state, card, status, dependencies.cli.now());
      answered.push(card.key);
      await save();
    }
  }
  const { placed, missing, pending } = organizeSummary(cards());
  output.log(
    `\n${placed} in place, ${missing} not available, ${pending} still to check.\n${palette.dim(`Progress: ${options.progress}`)}`,
  );
}
