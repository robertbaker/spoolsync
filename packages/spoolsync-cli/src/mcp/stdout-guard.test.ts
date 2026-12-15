import { expect, test } from "bun:test";
import { PassThrough } from "node:stream";

import { reserveStdout } from "./stdout-guard";

function fakeStream() {
  const chunks: string[] = [];
  const stream = new PassThrough() as unknown as NodeJS.WriteStream;
  const originalWrite = stream.write.bind(stream);
  stream.write = ((chunk: unknown, ...rest: unknown[]) => {
    chunks.push(String(chunk));
    return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof stream.write;
  return { stream, chunks };
}

test("reserveStdout keeps standard output for the protocol and sends every other write to stderr", async () => {
  const out = fakeStream();
  const err = fakeStream();
  const target = {
    log: (..._values: unknown[]) => {},
    info: (..._values: unknown[]) => {},
    debug: (..._values: unknown[]) => {},
    dir: (..._values: unknown[]) => {},
    dirxml: (..._values: unknown[]) => {},
    table: (..._values: unknown[]) => {},
    error: (...values: unknown[]) => err.chunks.push(`console.error:${values.join(" ")}`),
  };

  const protocol = reserveStdout(out.stream, err.stream, target);
  out.stream.write("stray library output\n");
  target.log("a debug line");
  target.info("a notice");
  target.table("rows");

  expect(out.chunks).toEqual([]);
  expect(err.chunks).toEqual([
    "stray library output\n",
    "console.error:a debug line",
    "console.error:a notice",
    "console.error:rows",
  ]);

  await new Promise<void>((resolve) => protocol.write('{"jsonrpc":"2.0"}\n', () => resolve()));
  expect(out.chunks).toEqual(['{"jsonrpc":"2.0"}\n']);
});
