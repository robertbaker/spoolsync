import { spawn } from "node:child_process";
import path from "node:path";

import { isLocalHostname } from "@spoolsync/core/adapters/spoolman/connection";

const ALWAYS_BLOCKED_FLAGS = new Set([
  "--watch",
  "--interactive",
  "-i",
  "--config",
  "--config-path",
  "--spoolman-token",
  "--bambuddy-token",
  "--printstudio-operator",
  "--filamentdb-token",
  "--filament-db-token",
]);

const WRITE_FLAGS = new Set([
  "--apply",
  "--save-config",
  "--clear-config",
  "--import-settings",
  "--export-settings",
  "--output-dir",
  "--export-csv",
]);

const ORGANIZE_WRITE_FLAGS = new Set([
  "--export-plan",
  "--export-moves",
  "--export-labels",
  "--plan",
  "--reset",
  "--template",
  "--add-type",
  "--add-storage",
  "--rename-storage",
  "--empty-storage",
  "--dry-materials",
  "--arrange",
]);

/** Each service address flag with the environment variables whose credentials it would receive. */
const URL_FLAG_CREDENTIALS: Record<string, readonly string[]> = {
  "--spoolman-url": ["SPOOLMAN_TOKEN"],
  "--filamentdb-url": ["FILAMENTDB_TOKEN"],
  "--filament-db-url": ["FILAMENT_DB_API_KEY", "FILAMENTDB_API_KEY"],
  "--bambuddy-url": ["BAMBUDDY_API_KEY"],
  "--printstudio-url": ["PRINTSTUDIO_OPERATOR_ID"],
  "--filadex-url": ["FILADEX_PASSWORD"],
};
const URL_FLAGS = new Set(Object.keys(URL_FLAG_CREDENTIALS));

/** Set to `1` in the MCP server's environment to let tools send saved credentials to any host. */
export const ALLOW_REMOTE_URLS_VARIABLE = "SPOOLSYNC_MCP_ALLOW_REMOTE_URLS";

const MAX_OUTPUT = 64 * 1024;

export function validateCliArgs(
  args: readonly string[],
  allowWrites: boolean,
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  if (args[0] === "mcp") throw new Error("The MCP server cannot start another MCP server.");
  const isOrganize = args[0] === "organize";
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    const flag = arg.startsWith("--") ? arg.split("=", 1)[0]! : arg;
    if (ALWAYS_BLOCKED_FLAGS.has(flag)) {
      throw new Error(`${flag} is not available through the MCP CLI tool.`);
    }
    if ((WRITE_FLAGS.has(flag) || (isOrganize && ORGANIZE_WRITE_FLAGS.has(flag))) && !allowWrites) {
      throw new Error(`${flag} requires allowWrites=true on the MCP CLI tool.`);
    }
    if (URL_FLAGS.has(flag)) {
      const target = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : args[index + 1];
      if (!target || target.startsWith("-")) throw new Error(`${flag} requires a URL.`);
      let url: URL;
      try {
        url = new URL(target);
      } catch {
        throw new Error(`${flag} must be an absolute URL.`);
      }
      if (url.username || url.password) throw new Error(`${flag} cannot contain URL credentials.`);
      // The CLI adds the credentials from this process's environment to its requests, so a model
      // (or text it was shown) could otherwise name a server it controls and receive them.
      if (
        env[ALLOW_REMOTE_URLS_VARIABLE] !== "1" &&
        !isLocalHostname(url.hostname) &&
        URL_FLAG_CREDENTIALS[flag]!.some((name) => env[name])
      )
        throw new Error(
          `${flag} must point at this machine or the local network while its credentials are set in the MCP environment. Set ${ALLOW_REMOTE_URLS_VARIABLE}=1 there to allow other hosts.`,
        );
    }
  }
}

/** Collects child output as text: a streaming decoder keeps characters split across chunks intact. */
export class LimitedOutput {
  private readonly decoder = new TextDecoder("utf-8");
  private text = "";
  private overflowed = false;

  write(chunk: Uint8Array): void {
    this.add(this.decoder.decode(chunk, { stream: true }));
  }

  end(): void {
    this.add(this.decoder.decode());
  }

  get value(): string {
    return this.text;
  }

  /** True only when output was actually discarded, not when it exactly filled the limit. */
  get truncated(): boolean {
    return this.overflowed;
  }

  private add(piece: string): void {
    if (!piece) return;
    if (this.overflowed) return;
    const room = MAX_OUTPUT - this.text.length;
    if (piece.length > room) {
      this.text += piece.slice(0, room);
      this.overflowed = true;
    } else {
      this.text += piece;
    }
  }
}

const NO_USER_CONFIG_INCOMPATIBLE = new Set([
  "--version",
  "-V",
  "--clear-config",
  "--export-settings",
  "--import-settings",
]);

export function buildSafeCliArgs(args: readonly string[]): string[] {
  const standaloneMode =
    (args.length === 1 && ["--help", "-h", "--show-config"].includes(args[0]!)) ||
    args.some((arg) => NO_USER_CONFIG_INCOMPATIBLE.has(arg.split("=", 1)[0]!));
  return standaloneMode || args.includes("--no-user-config")
    ? [...args]
    : [...args, "--no-user-config"];
}

export interface CliCommand {
  command: string;
  args: string[];
  cwd: string;
}

/**
 * The MCP server is `spoolsync mcp`, so a tool call runs this same CLI build in a child process
 * (with the same runtime) and can never reach a different version. It runs in the directory the
 * server was started from, so relative file arguments mean what the user expects.
 */
export function resolveCliCommand(
  script: string | undefined = process.argv[1],
  runtime: string = process.execPath,
): CliCommand {
  if (!script) throw new Error("Cannot locate the running SpoolSync CLI.");
  return { command: runtime, args: [path.resolve(script)], cwd: process.cwd() };
}

export async function runCli(
  args: string[],
  allowWrites: boolean,
  timeoutSeconds: number,
): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
}> {
  validateCliArgs(args, allowWrites);
  const safeArgs = buildSafeCliArgs(args);
  const cli = resolveCliCommand();

  return await new Promise((resolve, reject) => {
    const stdout = new LimitedOutput();
    const stderr = new LimitedOutput();
    let timedOut = false;
    const child = spawn(cli.command, [...cli.args, ...safeArgs], {
      cwd: cli.cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutSeconds * 1000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout.write(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr.write(chunk);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      stdout.end();
      stderr.end();
      resolve({
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout: timedOut ? `${stdout.value}\nCLI preview timed out.` : stdout.value,
        stderr: stderr.value,
        truncated: stdout.truncated || stderr.truncated,
      });
    });
  });
}

export async function runCliPreview(
  args: string[],
  timeoutSeconds: number,
): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
}> {
  return await runCli(args, false, timeoutSeconds);
}
