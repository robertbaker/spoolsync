import type { GitHooksConfig } from "bun-git-hooks";

// A script rather than `stagedLint`, which puts every staged file on one command line.
const config: GitHooksConfig = {
  "pre-commit": "bun tools/pre-commit.ts",
};

export default config;
