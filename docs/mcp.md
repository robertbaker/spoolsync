# SpoolSync MCP server

`spoolsync mcp` starts a local stdio MCP server that gives compatible clients access to SpoolSync
documentation and safe CLI previews and runs. It is part of the `spoolsync` CLI package, so it needs
no separate install (Node.js 22 or later).

## Run

Configure an MCP client to launch the CLI with the `mcp` argument:

```json
{
  "command": "npx",
  "args": ["-y", "spoolsync", "mcp"]
}
```

With the CLI installed globally, use `"command": "spoolsync", "args": ["mcp"]`. From the repository,
run `bun run spoolsync:mcp` or launch `bun run packages/spoolsync-cli/src/cli.ts mcp`.

`spoolsync mcp` takes no other arguments. The client starts the server over stdio. Standard output
carries only MCP protocol messages: any logging or warning from the CLI's shared libraries goes to
standard error, so do not redirect stdout or merge it with stderr.

## Capabilities

- Resources: `spoolsync://docs/architecture`, `spoolsync://docs/contributing`,
  `spoolsync://docs/overview`, `spoolsync://docs/cli`, `spoolsync://docs/mcp`, and
  `spoolsync://docs/documentation`. The guides are built into the CLI, so they are available
  without a repository checkout.
- `search_docs`: search the allowlisted project guides.
- `list_docs`, `read_doc`: discover and read a guide without requiring resource support.
- `cli_sources`: return current file/API flags and formats from the shared service registry.
- `cli_preview`: run a dry CLI preview with caller-supplied arguments and a bounded timeout.
- `cli_run`: run the CLI with caller-supplied arguments. Writes are denied by default; pass
  `allowWrites: true` to enable explicit file exports, settings changes, or remote `--apply` writes.
  User settings/config files and direct credential flags remain disabled; credentials come from the
  MCP process environment.

The tools run this same CLI build in a child process, with the same runtime and in the directory
the server was started from, so relative file arguments resolve against that directory.
`spoolsync mcp` itself cannot be started through `cli_run`.

The MCP does not drive the web app. To work in <https://app.spoolsync.com>, use a browser tool.
Configure service credentials in the MCP process environment instead of passing them as CLI
arguments. Remote CLI writes require the explicit `allowWrites: true` tool argument and `--apply`
in the CLI arguments.

While a service's credential is set in that environment, its `--*-url` flag must name this
machine or a local-network host, so a model cannot send the credential to a server it picked. Set
`SPOOLSYNC_MCP_ALLOW_REMOTE_URLS=1` in the MCP environment to allow other hosts.
