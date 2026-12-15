import { Writable } from "node:stream";

/**
 * The console methods that print to standard output. `warn`, `error` and `trace` already use
 * stderr.
 */
const STDOUT_CONSOLE_METHODS = ["log", "info", "debug", "dir", "dirxml", "table"] as const;

/**
 * MCP over stdio uses standard output for JSON-RPC messages and nothing else: one stray line from a
 * shared CLI library, a dependency or a debug statement corrupts the stream and drops the client's
 * connection. This takes the real standard output for the protocol and sends every other write to
 * standard error, whether it comes from `process.stdout.write` or the `console` methods (Bun's
 * console writes to the descriptor directly, so it is redirected as well).
 *
 * Call it before anything else loads. It returns a stream that reaches the real standard output;
 * hand that to the MCP transport and nothing else.
 */
export function reserveStdout(
  stdout: NodeJS.WriteStream = process.stdout,
  stderr: NodeJS.WriteStream = process.stderr,
  target: Pick<Console, (typeof STDOUT_CONSOLE_METHODS)[number] | "error"> = console,
): Writable {
  const protocolWrite = stdout.write.bind(stdout) as (
    chunk: string | Uint8Array,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) => boolean;
  const protocol = new Writable({
    write(chunk: Buffer | string, encoding, callback) {
      protocolWrite(chunk, encoding, callback);
    },
  });

  stdout.write = ((chunk: string | Uint8Array, encoding?: unknown, callback?: unknown) =>
    stderr.write(chunk, encoding as BufferEncoding, callback as () => void)) as typeof stdout.write;
  for (const method of STDOUT_CONSOLE_METHODS) {
    target[method] = (...values: unknown[]) => target.error(...values);
  }
  return protocol;
}
