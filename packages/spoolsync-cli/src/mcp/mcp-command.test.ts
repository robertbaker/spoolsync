import { expect, test } from "bun:test";
import path from "node:path";

const compiled = process.env["SPOOLSYNC_CLI_PATH"];
const cli = compiled ? path.resolve(compiled) : path.join(import.meta.dir, "../cli.ts");
const runtime = compiled ? "node" : process.execPath;

function spawnMcp(args: string[] = []) {
  return Bun.spawn([runtime, cli, "mcp", ...args], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, SPOOLSYNC_CONFIG_DIR: process.env["SPOOLSYNC_CONFIG_DIR"] ?? "" },
  });
}

test("spoolsync mcp writes only JSON-RPC messages to standard output", async () => {
  const child = spawnMcp();
  const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "cli_run", arguments: { args: ["--version"] } },
  });
  child.stdin.flush();

  const lines: string[] = [];
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  const seen = new Set<number>();
  while (seen.size < 3) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      if (!line.trim()) continue;
      lines.push(line);
      const id = (JSON.parse(line) as { id?: number }).id;
      if (typeof id === "number") seen.add(id);
    }
  }
  child.kill();

  expect(lines.length).toBeGreaterThanOrEqual(3);
  for (const line of lines) expect(JSON.parse(line)).toMatchObject({ jsonrpc: "2.0" });
  const tools = JSON.parse(
    lines.find((line) => (JSON.parse(line) as { id?: number }).id === 2) ?? "{}",
  ) as {
    result: { tools: { name: string }[] };
  };
  expect(tools.result.tools.map((tool) => tool.name).toSorted()).toEqual([
    "cli_preview",
    "cli_run",
    "cli_sources",
    "list_docs",
    "read_doc",
    "search_docs",
  ]);
}, 30_000);

test("spoolsync mcp rejects extra arguments on standard error without touching standard output", async () => {
  const child = spawnMcp(["--json"]);
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(stdout).toBe("");
  expect(stderr).toContain("takes no arguments");
  expect(code).toBe(2);
});
