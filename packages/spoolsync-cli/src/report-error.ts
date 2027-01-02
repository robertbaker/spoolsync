import { ApplyReloadError } from "@spoolsync/core/apply";

import { ExecutionError } from "./execution";
import { publicApplyLog } from "./json-report";
import { applyResults, createPalette } from "./presentation";
import type { CliOutput } from "./runtime";

export function reportError(error: unknown, json: boolean, output: CliOutput): void {
  const message = error instanceof Error ? error.message : String(error);
  if (json) {
    output.log(
      JSON.stringify(
        {
          error: { message },
          ...(error instanceof ExecutionError
            ? {
                applied: publicApplyLog(error.applied),
                written: error.written,
                ...(error.rollbackFiles.length ? { rollbackFiles: error.rollbackFiles } : {}),
              }
            : error instanceof ApplyReloadError
              ? { applied: publicApplyLog(error.log) }
              : {}),
        },
        null,
        2,
      ),
    );
  } else {
    const color = Boolean(output.stderrIsTTY ?? output.isTTY);
    const palette = createPalette(color);
    output.error(`${palette.red(palette.bold("spoolsync:"))} ${message}`);
    if (error instanceof ExecutionError) {
      if (error.applied) output.error(applyResults(error.applied, color));
      if (error.written.length)
        output.error(
          `Files already replaced:\n${error.written.map((file) => `  ${file}`).join("\n")}`,
        );
      if (error.rollbackFiles.length)
        output.error(
          `Rollback ${error.rollbackFiles.length === 1 ? "file" : "files"}:\n${error.rollbackFiles.map((file) => `  ${file}`).join("\n")}`,
        );
    } else if (error instanceof ApplyReloadError) output.error(applyResults(error.log, color));
    output.error(palette.dim('Run "spoolsync --help" for usage.'));
  }
  output.setExitCode(1);
}
