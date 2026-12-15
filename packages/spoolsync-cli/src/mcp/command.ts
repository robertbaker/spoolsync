import { reserveStdout } from "./stdout-guard";

/**
 * `spoolsync mcp`: serves the MCP tools over stdio. Standard output carries only JSON-RPC; the
 * guard goes in before the server and its dependencies load, and everything else (usage errors,
 * warnings, logging from shared CLI code) goes to standard error.
 */
export async function runMcpCommand(args: readonly string[]): Promise<void> {
  if (args.length > 0) {
    process.stderr.write(`spoolsync mcp takes no arguments (got ${args.join(" ")}).\n`);
    process.exitCode = 2;
    return;
  }
  const protocolOutput = reserveStdout();
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const { connectMcpServer } = await import("./server");
  await connectMcpServer(new StdioServerTransport(process.stdin, protocolOutput));
}
