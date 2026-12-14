# SpoolSync MCP server

This local stdio MCP server gives compatible clients access to SpoolSync documentation, safe CLI
previews, and controls for the repository's Svelte web app.

## Run

Install the repository dependencies and Chromium, then configure an MCP client to launch
`src/server.ts` from this package. The repository root script is also available when running
manually:

```sh
bun install
bunx playwright install chromium
```

```json
{
  "command": "bun",
  "args": ["run", "D:/git/spoolsync/packages/spoolsync-mcp/src/server.ts"]
}
```

To launch it manually from the repository root, run `bun run spoolsync:mcp`.

The client starts the server over stdio. Do not redirect stdout; MCP protocol messages use it.

## Capabilities

- Resources: `spoolsync://docs/architecture`, `spoolsync://docs/contributing`,
  `spoolsync://docs/overview`, `spoolsync://docs/cli`, `spoolsync://docs/mcp`,
  `spoolsync://docs/documentation`, and `spoolsync://docs/webAppParity`.
- `search_docs`: search the allowlisted project guides.
- `list_docs`, `read_doc`: discover and read a guide without requiring resource support.
- `cli_sources`: return current file/API flags and formats from the shared service registry.
- `cli_preview`: run a dry CLI preview with caller-supplied arguments and a bounded timeout.
- `cli_run`: run the CLI with caller-supplied arguments. Writes are denied by default; pass
  `allowWrites: true` to enable explicit file exports, settings changes, or remote `--apply` writes.
  User settings/config files and direct credential flags remain disabled; credentials come from the
  MCP process environment.
- `webapp_start`, `webapp_status`, `webapp_stop`: manage or inspect the Vite app on loopback.
  Stop only terminates a server started by this MCP process.
- `webapp_open`, `webapp_inspect`, `webapp_navigate`, `webapp_wait`, `webapp_click`, `webapp_fill`,
  `webapp_select`, `webapp_set_checkbox`, `webapp_press_key`, `webapp_load_sample`,
  `webapp_upload`, `webapp_download`, `webapp_screenshot`, `webapp_close`:
  control a persistent, headless Chromium tab for the Svelte app (`inventory`, `insights`, `load`,
  `review`, `apply`, `tools`, `workshop`, `organize`, `share`, `settings`). `webapp_inspect` returns
  the active route, heading, modal dialog state, visible text, and interactive controls without
  input values. Uploads accept supported inventory formats up to 20 MB per file. Downloads are
  saved in the operating system temp directory.
- `webapp_wait`: wait for text to appear/disappear or the URL to change before inspecting the page.
- `webapp_workflow_link`: return a loopback URL for any Svelte app route and optional query params.

The MCP-controlled browser has its own tab storage and browser session. It does not attach to the
user's personal browser profile. If Playwright cannot find its installed Chromium, set
`SPOOLSYNC_CHROMIUM_EXECUTABLE` to an installed Chromium-based browser executable. `webapp_inspect`
omits field values, and clearing or unloading browser inventories through `webapp_click` requires
`confirmDestructive: true`. Configure service credentials in the MCP process environment instead of
passing them as CLI arguments. Remote CLI writes require the explicit `allowWrites: true` tool
argument and `--apply` in the CLI arguments.
