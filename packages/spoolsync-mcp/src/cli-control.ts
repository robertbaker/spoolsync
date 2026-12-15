import { spawn } from "node:child_process";

import { repositoryRoot } from "./docs";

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

const URL_FLAGS = new Set([
  "--spoolman-url",
  "--filamentdb-url",
  "--filament-db-url",
  "--bambuddy-url",
  "--printstudio-url",
  "--filadex-url",
]);

const MAX_OUTPUT = 64 * 1024;

export function validateCliArgs(args: readonly string[], allowWrites: boolean): void {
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
    }
    if (arg === "web") throw new Error("Use the web app control tools to start the web app.");
  }
}

function appendLimited(current: string, chunk: Buffer): string {
  if (current.length >= MAX_OUTPUT) return current;
  return (current + chunk.toString("utf8")).slice(0, MAX_OUTPUT);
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

  return await new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const child = spawn("bun", ["run", "packages/spoolsync-cli/src/cli.ts", ...safeArgs], {
      cwd: repositoryRoot,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutSeconds * 1000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout = appendLimited(stdout, chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = appendLimited(stderr, chunk);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout: timedOut ? `${stdout}\nCLI preview timed out.` : stdout,
        stderr,
        truncated: stdout.length >= MAX_OUTPUT || stderr.length >= MAX_OUTPUT,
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
