# SpoolSync MCP server

This local stdio MCP server gives compatible clients access to SpoolSync documentation, safe CLI
previews, and controls for the hosted web app at <https://app.spoolsync.com>. No local web server
is needed.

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
  `spoolsync://docs/overview`, `spoolsync://docs/cli`, `spoolsync://docs/mcp`, and
  `spoolsync://docs/documentation`.
- `search_docs`: search the allowlisted project guides.
- `list_docs`, `read_doc`: discover and read a guide without requiring resource support.
- `cli_sources`: return current file/API flags and formats from the shared service registry.
- `cli_preview`: run a dry CLI preview with caller-supplied arguments and a bounded timeout.
- `cli_run`: run the CLI with caller-supplied arguments. Writes are denied by default; pass
  `allowWrites: true` to enable explicit file exports, settings changes, or remote `--apply` writes.
  User settings/config files and direct credential flags remain disabled; credentials come from the
  MCP process environment.
- `webapp_open`, `webapp_inspect`, `webapp_navigate`, `webapp_wait`, `webapp_click`, `webapp_fill`,
  `webapp_select`, `webapp_set_checkbox`, `webapp_press_key`, `webapp_load_sample`,
  `webapp_upload`, `webapp_download`, `webapp_screenshot`, `webapp_close`:
  control a persistent, headless Chromium tab for app.spoolsync.com (`inventory`, `insights`, `load`,
  `review`, `apply`, `tools`, `workshop`, `organize`, `share`, `settings`). `webapp_inspect` returns
  the active route, heading, modal dialog state, visible text, and interactive controls without
  input values. Uploads accept supported inventory formats up to 20 MB per file. Downloads are
  saved in the operating system temp directory.
- `webapp_query`: count and read elements by role and name (rows, headings, tables, dialogs) without
  interacting. `webapp_inspect` and every action snapshot also include headings and tables (headers
  plus up to 30 rows each).
- `webapp_hover`, `webapp_scroll`, `webapp_type`, `webapp_drag`, `webapp_history`: hover, scroll,
  type into the focused field, drag one control onto another (such as Organize shelf slots), and
  reload or go back/forward. Click, hover, drag, and query accept roles such as `button`, `link`,
  `tab`, `option`, `combobox`, `row`, `cell`, and `listitem`.
- `webapp_configure`: set the viewport (`mobile`, `tablet`, `desktop`, or exact pixels), color scheme,
  and reduced motion to test responsive layouts and themes.
- `webapp_diagnostics`: console errors/warnings, uncaught exceptions, failed requests, and HTTP
  4xx/5xx responses (URLs without query strings) since the tab opened.
- `webapp_screenshot`: full page by default, the viewport with `fullPage: false`, or one control when
  `role` and `name` are given.
- `webapp_wait`: wait for text to appear/disappear or the URL to change before inspecting the page.
- `webapp_workflow_link`: return an app.spoolsync.com URL for any app route and optional query params.

The MCP-controlled browser has its own tab storage and browser session. It does not attach to the
user's personal browser profile. Set `SPOOLSYNC_APP_URL` only to point the tools at another deployment while developing. If Playwright cannot find its installed Chromium, set
`SPOOLSYNC_CHROMIUM_EXECUTABLE` to an installed Chromium-based browser executable. `webapp_inspect`
omits field values, and clearing or unloading browser inventories through `webapp_click` requires
`confirmDestructive: true`. Configure service credentials in the MCP process environment instead of
passing them as CLI arguments. Remote CLI writes require the explicit `allowWrites: true` tool
argument and `--apply` in the CLI arguments.
