import { OPTION_SPECS } from "./completion";

const VALUE_FLAGS: ReadonlySet<string> = new Set(
  OPTION_SPECS.filter((spec) => spec.kind !== "flag").map((spec) => spec.flag),
);

/**
 * The indexes in `args` that are in flag position, that is, not the separate value of an option
 * such as `--spoolman <file>`. Inline values (`--spoolman=file`) are already part of their flag.
 */
export function flagPositions(args: readonly string[]): Set<number> {
  const positions = new Set<number>();
  for (let index = 0; index < args.length; index++) {
    positions.add(index);
    if (VALUE_FLAGS.has(args[index]!)) index++;
  }
  return positions;
}

/** Whether `flag` appears in flag position (not as another option's value). */
export function hasFlagAtPosition(args: readonly string[], flag: string): boolean {
  const positions = flagPositions(args);
  return args.some((arg, index) => positions.has(index) && arg === flag);
}

export function explicitConfigPath(args: readonly string[]): string | undefined {
  const positions = flagPositions(args);
  const index = args.findIndex(
    (arg, index) => positions.has(index) && (arg === "--config" || arg.startsWith("--config=")),
  );
  if (index < 0) return undefined;
  const flag = args[index]!;
  return flag === "--config" ? args[index + 1] : flag.slice("--config=".length);
}
