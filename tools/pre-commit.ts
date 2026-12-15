/**
 * Formats and lints the staged files, in batches: one command naming every file of a large commit
 * is longer than Windows allows. Run by the pre-commit hook (`git-hooks.config.ts`).
 */
import { readFileSync } from "node:fs";

/** Cmd.exe stops at 8191 characters; this leaves room for the command and its options. */
export const MAX_ARGUMENT_CHARS = 6000;

const FORMATTED =
  /\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|vue|svelte|html|css|scss|less|pcss|postcss|md|mdx|graphql|gql|graphqls|yaml|yml|toml|json|jsonc|json5|hbs)$/;
const LINTED = /\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|vue|svelte|astro)$/;

/** Splits paths into groups that each fit on one command line, keeping their order. */
export function batches(files: readonly string[], limit = MAX_ARGUMENT_CHARS): string[][] {
  const groups: string[][] = [];
  let length = 0;
  for (const file of files) {
    // The space before it, and the quotes it may need.
    const size = file.length + 3;
    if (!groups.length || length + size > limit) {
      groups.push([]);
      length = 0;
    }
    groups.at(-1)!.push(file);
    length += size;
  }
  return groups;
}

/** Runs a command over the files batch by batch; every batch runs even after one fails. */
function runBatched(command: readonly string[], files: readonly string[]): boolean {
  let passed = true;
  for (const batch of batches(files)) {
    const { success } = Bun.spawnSync([...command, ...batch], {
      stdout: "inherit",
      stderr: "inherit",
    });
    passed &&= success;
  }
  return passed;
}

function stagedFiles(): string[] {
  const { stdout, success } = Bun.spawnSync([
    "git",
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=ACMR",
    "-z",
  ]);
  if (!success) throw new Error("Could not list the staged files.");
  return stdout.toString().split("\0").filter(Boolean);
}

function main(): boolean {
  const staged = stagedFiles();
  const before = new Map(staged.map((file) => [file, readFileSync(file)]));
  const formatted = runBatched(
    ["bunx", "oxfmt", "--no-error-on-unmatched-pattern"],
    staged.filter((file) => FORMATTED.test(file)),
  );
  const linted = runBatched(
    ["bunx", "oxlint", "--fix", "--no-error-on-unmatched-pattern"],
    staged.filter((file) => LINTED.test(file)),
  );
  if (!formatted || !linted) return false;
  // Only what the tools rewrote is staged again.
  const rewritten = staged.filter((file) => !readFileSync(file).equals(before.get(file)!));
  return runBatched(["git", "add", "--"], rewritten);
}

if (import.meta.main && !main()) process.exit(1);
