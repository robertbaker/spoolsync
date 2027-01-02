# Architecture

SpoolSync has a static Astro marketing site, a dedicated Svelte browser app, and a Node.js CLI. The Svelte app and CLI use the private `@spoolsync/core`
TypeScript workspace package. Astro and Vite write the respective Cloudflare build outputs under
`apps/site/.cloudflare/output/` and `apps/web/.cloudflare/output/`. The app build cache includes
its output and the shared source files that go into the bundle. Each is a separate Cloudflare Worker
serving static assets: the site
(`apps/site/cloudflare.config.ts`) at `www.spoolsync.com` and the app (`apps/web/cloudflare.config.ts`) at
`app.spoolsync.com`. The site links to the app through `APP_URL` (`packages/spoolsync-web-shared/src/config/site.ts`,
overridable with `PUBLIC_APP_URL`), and its on-demand routes (`apps/site/src/pages/`, served by the Astro Cloudflare adapter's Worker) redirect the old `/app/`, `/load`, `/sync`,
`/inventory`, and `/connections` addresses there (`apps/site/src/features/redirects/legacy-pages.ts`). Turborepo (`turbo.json`) builds both and `bun run deploy` ships both with `cf deploy`; each app's
`cloudflare.config.ts` is the source of truth for its Worker (the site's Worker is built by `@astrojs/cloudflare`). The two origins have
separate browser storage, and nothing is carried over from the website to the app. The CLI npm package does not bundle the app; use the hosted origin.

The Svelte app opens on a filterable inventory workspace. Inventory shows how many spool records
need attention and links directly to staged health fixes. Sync opens the comparison when at least
two sources are loaded and points to Add Sources when a second one is needed.
Add Sources handles file imports, direct
Spoolman, Bambuddy, FilamentDB, and TigerTag cloud reads, empty target inventories, and the sample
inventories (also opened by `#/load?sample=1`). Sample loading stops if an inventory has already
finished loading in the tab. Clearing samples checks each stored inventory against the built-in set
of sample records and removes only workspace choices that refer to those records.
Unloading all services also invalidates loads in progress, including services with no loaded snapshot.
The Bambuddy and FilamentDB forms share one component
driven by the `SERVER_CONNECTIONS` registry (`apps/web/src/features/sources/server-connections.ts`); the source
lists there derive from the shared service registry. Health links findings to the affected spool records and includes the reorder list.
Bulk health fixes queue remaining-weight and location corrections for selected eligible records.
An issue can have several staged fixes for separate groups. A source record can have one staged
value per field. Search, brand, material, and source filters let users select or deselect the full
result set while keeping selections outside the filters. The Selected only view shows the group
before staging, and selection undo and redo treat filtered bulk actions as one step.
Users can add, edit, or remove staged fixes from Health or the preview, with undo and redo for each action.
The tab saves both health editors, the staged batch, its undo and redo history, and per-field
preview inclusion choices in session storage. Drafts survive refresh and route changes and only
load against the same inventory snapshots. Clearing inventories also clears their drafts.
After a remote write attempt the batch reconciles with the refreshed inventory and starts a new
undo history. Settings shows completed downloads and write attempts from the browser's sync
history. Recent Spoolman writes keep a bounded rollback record in browser storage. It records
the effective values Spoolman confirmed, including fields that landed before a separate part
of the same write failed.
Sync history previews the exact values that can be restored from the original server. Spool search
and field filters scope the bulk selection controls without changing selections outside the results.
Selected only brings the full restore selection into view, with search and field filters restored
when the user switches back. The app remembers the selection and its undo and redo history in the
tab. Selecting or deselecting a filtered group counts as one step.
If the undo history exceeds browser storage limits, the app tries to save the current selection
on its own and keeps the undo stack available while the preview is open.
The confirmation dialog lists the exact selected field changes by spool. The app rechecks those
changes after confirmation and stops for a new review if they differ. The Spoolman adapter then
checks each spool immediately before its restore and leaves that spool alone if any selected
value has changed. Spoolman does not expose an atomic compare-and-update in this workflow.
The rollback results compare each attempted field with the refreshed Spoolman inventory. Failed
fields can be retried after reviewing current eligibility and selecting the fields to try again.
Fields without a readback can be verified separately before they become eligible for retry.
Before dispatching a confirmed restore, the app saves an attempt so that reopening it after
an interrupted request can check what reached Spoolman. If the browser cannot save that attempt,
the restore stops before sending any updates.
Sync history stores each confirmed rollback and retry under the original write. It retains up to
20 recent writes and 20 attempts per write within a browser storage budget. A retry report lists
only the failed fields it considered, and older attempts remain available for review. Verification
updates the same attempt, and retry actions are available on the latest attempt. Reports open
without a server request unless an interrupted attempt needs reconciliation. Reports can be
exported with their retained field-by-field results. Clearing sync history also clears them.
The attempt comparison aligns two saved reports by spool ID and field. It distinguishes fields
absent from an attempt and can filter to earlier failures that were restored, still failed, or
need review after being skipped, unverified, or left out. Each filter shows its current result count.
Earlier writes can still use the shared rollback-file review.
The single-server rollback workspace keeps the tab's Sync field choices and staged bulk edits intact
while it prepares and refreshes a restore. The full workspace reconciles its draft with the
refreshed inventory after the write.
The dedicated preview combines the selected changes into one update per source record and uses
the shared planner.
Sync offers shortcuts to the match review queue and the spool groups with unresolved fields. Opening a spool there also lets
you stage remaining-weight and location corrections where supported, including with a single source.
The Sync group search can find a group by the name, brand, material, location or native ID of any
linked record.
Sync keeps a tab-local undo and redo history for match decisions and review choices while the same
inventory snapshots are loaded. The history survives refresh and navigation to Apply.
The Sync decision timeline previews the changes between the current and selected steps before
restoring a saved state. Returning to a step keeps the intervening steps available to redo.
The comparison view can show differences between any two retained steps. It reads both snapshots
independently of the current plan and history cursor.
Search matches any spool linked to a comparison row. Users can combine search with a match
decision or field choice filter while keeping both steps selected.
Apply uses the shared planner and shows per-source changes before file export or a confirmed write.
Users can leave out individual fields, link IDs, or new records. File exports and remote writes use
the selected plan. Apply remembers inclusion choices and undo and redo in the tab across refresh
and navigation. Sync and Health previews have separate selection histories tied to the loaded
inventory snapshots. Each filtered bulk action is one history step.
TigerTag previews the complete note that a sync will write and lists tag additions separately.
Both file exports and cloud writes use those selections. Note enrichment adds only complete
entries that fit within the 500-character limit. Rollback files store comparable field changes,
including note edits. TigerTag tags are outside that format.
On phones, Sync stacks source values under each field and moves focus to the selected spool.
Apply can search each source's preview and select or deselect matching changes without altering
choices outside the search. Included only shows the full selection and restores the search when
switched off.
Writes to any service loaded from its server use the shared apply controller, require explicit
confirmation, and save a downloadable rollback file first by default. Settings reviews a rollback
file against the loaded inventory and restores it through the same controller. Connections are saved in browser storage and requests
go directly from the browser; Spoolman must allow the app's exact origin through CORS. Insights,
Workshop and Settings load on demand. Screens never copy inventory rules into Svelte components.
Only one write per service can run in a tab. An older write can record its outcome after a source
changes or is unloaded, but its readback cannot overwrite or invalidate the newer workspace snapshot.
On-demand screens show a loading status and offer an app reload if their download fails.
Accepted cleanups and reference values join the plan through `acceptedRecordEdits`.

The core package owns health batch transitions, spool filtering, rollback selection and retries,
outcome comparison, and report serialization. Its rollback execution coordinates a post-confirmation
recheck, a pre-write checkpoint, and readback through injected operations. The web app binds those
operations to Spoolman, the existing apply controller, and browser storage, and supplies the clock
and attempt IDs. Svelte handles the dialog, input state, and focus.
The shared Sync session owns match decisions, field choices, creation targets, and plan exclusions
and accepts injected persistence. Core also supplies the Sync review and Apply preview models.
Its `ImportQueue` reads dropped files one at a time with injected detection, parsing, persistence,
and request revisions. Later drops wait when a file needs a format choice and while the selected
format loads. The queue reports notices as codes that `LoadScreen` words. `organize-view` holds
the Organize screens' filters, shelf lookups, highlights, and arrange presets (`suggestOrganizeSpot` in `arrange.ts` finds one spool a spot while keeping every other spool's assigned space reserved, and the assistant tools use it); the app reads and
writes saved Organize progress through one injected `OrganizeStore`
(`apps/web/src/features/organize/organize-store.ts`).
The app uses the browser download and write controllers in `apps/web/src/features`.

## Code boundaries

| Location                                            | Responsibility                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/features/<feature>/`                  | One app feature: its Svelte views, browser adapters, and storage                                                        |
| `apps/web/src/components/`, `.../browser/`          | UI and browser helpers several app features use                                                                         |
| `apps/site/src/pages/`, `apps/site/src/components/` | Website pages and UI                                                                                                    |
| `apps/site/src/features/<feature>/`                 | One website feature                                                                                                     |
| `packages/spoolsync-web-shared/src/`                | `@spoolsync/web-shared`: i18n, DOM and storage helpers, and the features (services, units, affiliates) both apps import |
| `packages/spoolsync-core/src/core/`                 | Common inventory model, normalization, comparison, and matching                                                         |
| `packages/spoolsync-core/src/adapters/`             | Service formats, field mapping, and supported API clients                                                               |
| `packages/spoolsync-core/src/workflow/`             | Workflows by feature: sources, export, sync, rollback, health, etc.                                                     |
| `packages/spoolsync-core/src/workflow.ts`           | Public workflow entry point                                                                                             |
| `packages/spoolsync-core/src/planner.ts`            | Resolutions and planned updates or creations                                                                            |
| `packages/spoolsync-core/src/apply.ts`              | Remote writes and inventory refresh                                                                                     |
| `packages/spoolsync-core/src/assistant/`            | Provider-neutral AI assistant loop, wire formats, and tool specs                                                        |
| `packages/spoolsync-cli/src/`                       | Arguments, reports, output staging, and CLI execution                                                                   |
| `packages/spoolsync-cli/src/mcp/`                   | `spoolsync mcp`: MCP stdio server, documentation resources, and CLI tools                                               |
| `e2e/`                                              | Browser workflow tests                                                                                                  |
| `tools/`                                            | Reference checks, snapshot and app service-worker helpers, social assets                                                |

Keep shared inventory logic independent of Astro, Svelte, browser storage, and filesystem writes.
Adapters describe service capabilities; clients handle presentation, credentials, and output destinations.

`spoolsync mcp` (`packages/spoolsync-cli/src/mcp/`) serves the repository's contributor and usage guides
as MCP resources, with list/read/search tools. It reports CLI inputs from the shared service registry
and runs this same CLI build in a child process; writes require `allowWrites: true` on the MCP call
and explicit CLI write options. It does not drive the web app. Standard output carries only JSON-RPC:
`stdout-guard.ts` hands the real output to the MCP transport and sends every other write, including
`console` output from shared CLI code, to standard error. The MCP SDK loads only for this command.
Start it with `spoolsync mcp` (from the repository, `bun run spoolsync:mcp`) in an MCP client's stdio
server configuration.

The Svelte app also includes an optional, browser-local AI Assistant (`Alt+A`, the draggable
floating button, or the top bar button on phones) backed by `@spoolsync/core/assistant`. Users configure their own provider
(OpenAI, Anthropic, Google Gemini, OpenRouter, Ollama, or a custom OpenAI-compatible endpoint) in
Settings; API keys stay in `localStorage` and are excluded from settings exports. Mutating
assistant tools (staging health fixes, updating settings, loading samples, accepting sync
suggestions, clearing inventories) always prompt for explicit user confirmation before executing.
Each assistant turn uses the provider, endpoint, key, and model selected when it starts.
Editing the model invalidates a pending connection test so its result applies to the tested model.

Some browser controllers the app uses live outside `apps/web`. `LoadState`
(`apps/web/src/features/sources/load-state.ts`) receives an `InventoryStorage` implementation and owns per-source
request revisions, restored inventories, persistence, and unloading. A file is given a revision only
once it is accepted, so a dropped, oversize or unparseable file cannot cancel a server load in
flight, and a server request is also checked against an API floor (`invalidateApi`) that a
connection change raises. `SyncSession` (`packages/spoolsync-core/src/workflow/sync/sync-session.ts`) receives a `SyncPersistence`
implementation and owns matching, resolution reconciliation, source selection, and group filtering
without accessing browser storage or the DOM. `sync-history-cursor.ts` manages history navigation
and the undo and redo stacks. `DownloadController` receives export, download, and
date functions; it handles alternate files, combined warnings, status updates, and errors in one
place. `ApplyController` depends on `ApplyService` and `ApplyTarget` interfaces; its constructor
receives inventory persistence and confirmation callbacks. `createApplyServices` supplies the
concrete browser adapters and resolves current credentials for each write attempt; it imports
`@spoolsync/core/apply` only when a write runs, and `ApplyReloadError` lives in `core/apply-error.ts`
so the controller can recognise it without that code.

## Supported tools registry

`packages/spoolsync-core/src/core/services.ts` is the single source of truth for which tools exist and
what they can do. `SERVICES` is `satisfies Record<SourceId, ServiceInfo>`, so a `SourceId` without an
entry (or an entry for an unknown id) fails to compile. Each entry holds the display names, vendor URL,
platforms, capabilities (`file-import`, `file-export`, `api-import`, `api-export`, from the service's
point of view), read and write file formats, which clients ship an API integration (`browser`, `cli`),
and the CLI options. `core/model.ts` derives `SERVICE_CAPABILITIES`, `WritableSourceId`,
`WRITABLE_SOURCE_IDS`, and `SOURCE_LABELS` from it; `SOURCE_IDS` stays the canonical id list and a test
keeps both equal. Helpers (`readSummary`, `writeSummary`, `countWord`, `SERVICE_COUNT`) produce the text
other layers show.

### Adding a comparable field to an adapter

`COMPARABLE_FIELDS` (`core/model.ts`) lists the fields compared between services. `lotNr` (Lot / batch),
`finish` (free text such as Basic, Matte, Silk) and `td` (HueForge transmission distance, numeric) are
comparable but opt-in: `core/comparison/fields.ts` keeps them out of every service's `SOURCE_FIELDS`
until the service lists them in `ENABLED_EXTRA_FIELDS`. To enable one for a service, map it in the
adapter's load path (replace the `null` default), write it in every write path (file export and API
create/update, reading `PlannedUpdate.changes` and `PlannedCreate.values`), add the field name to that
service's entry in `ENABLED_EXTRA_FIELDS`, and add round-trip tests. The planner, conflict view, pair
review, cleanup, CLI `--resolve`, completion and help already handle the field generically.
`finish` compares order- and alias-insensitively through `core/finish.ts` (adapters re-export it from `field-values/finish.ts`), and `material` differences where one value is the base type of the other (`core/material.ts`) become a fill of the more specific value instead of a conflict.

`packages/spoolsync-web-shared/src/features/services/services.ts` adds the web-only half, again keyed by `SourceId`: icon, the "where do I find the
export" instructions, and card summaries. It builds `SERVICE_VIEWS`, the derived records used by the home
page's filterable "Supported tools" matrix, the app's per-service file pickers (including each input's
`accept` attribute, derived from the read formats), the Credits page, the setup guide
(`source-guides.ts`), the site description, and the footer disclaimer. Raster logos are attached in
`service-logos.ts`, which only works inside the Astro build. Counts such as "thirteen tools" are
computed, never typed.

Markdown cannot import, so `tools/sync-services-docs.ts` rewrites marked regions in `README.md` and the
package READMEs: `<!-- services:start -->...<!-- services:end -->` holds the capability table and
`<!-- services:NAME:start -->` regions hold named lists, counts, and the CLI option and write tables.
Run `bun run docs:services` after editing the registry; `bun run docs:services:check` fails when a region
is stale. A unit test compares the registry with `SOURCE_IDS` and the adapter capabilities.

When adding an adapter: add its id to `SOURCE_IDS`, its entry to `SERVICES` and `SERVICE_WEB`, its
cross-id field to `CrossIds` and `NATIVE_CROSS_ID` (`core/model.ts`, which identity linking, plan links
and the drawer labels all read), its logo credit if it ships one, then run `docs:services`. Verify the read/write and API claims against the
adapter (`loadX`, `exportX`, client/apply modules) so the registry stays accurate.

## Website navigation

The website has no inventory pages. Its "Inventory" entry (`NAV_LINKS` in `packages/spoolsync-web-shared/src/config/site.ts`)
links to the app, and the old addresses redirect there. The top navigation is the vendored `SiteHeaderFull`, mounted by
`layouts/BaseLayout.astro` through `SiteBaseLayout` and configured in `config/ui/header.ts`. Its `header-actions` slot holds the
accent picker (`components/AccentPicker.astro`, wired by `features/theme/accent-picker.ts`), the changelog button and the Install
button. The site has no command palette or keyboard-shortcuts dialog; those live in the app.

`/connections`, `/load`, `/sync`, and `/inventory` are answered by on-demand Astro routes
(`apps/site/src/pages/{load,sync,inventory,connections}.ts`, `legacyPageResponse`), which carry `sample` and `spool` query parameters into
the app's hash route.

## Inventory detection and match answers

`detectInventorySources` (core `workflow/sources/detect.ts`) picks the service for each dropped file: unique
header or field signatures decide first (Spool Hoarder CSV columns, including quoted headers and
spreadsheet separator directives, Spool and SpoolKeep JSON,
Spoolio's `version` + `filaments`), then each plausible parser is tried and only parsers that read at
least one spool count. Several matches are shown as choices and nothing is guessed. Suggestions are
never merged without an explicit answer; match answers are saved in localStorage and can be reset.
`combinedInventoryCsv` (core `workflow/export/combined.ts`) writes every loaded spool to one CSV tagged by
service. The last two columns carry the filament finish and transmission distance (`td`). Unknown
or non-finite measurements have blank cells, and measured zeroes are preserved. Cells that
spreadsheets would read as formulas are prefixed with an apostrophe because
inventory files are untrusted. Service CSVs are guarded the same way only where that service's own importer or
exporter uses the leading apostrophe (Spoolman, Bambuddy, Filament DB); the loader then strips it again. The
3DFilamentProfiles, Filameter and Filadex CSVs are written as the service expects, without a guard, because an
apostrophe would be imported into the service as part of the stored text. `apps/web/src/features/sources/sample-data.ts` provides invented inventories that are
offered only when nothing is loaded, so they can never replace a real inventory.

## Adapter modules

Adapter entry points preserve their public imports while delegating to modules with narrower
responsibilities. API writes run through `packages/spoolsync-core/src/remote-access/apply-loop.ts`, which writes each change on its own
and logs it; each adapter supplies how to write a change and the wording of its log lines:

- TigerTag separates its schema, common-model mapping and twin grouping, file loading, record
  mutation, and file export. Cloud authentication, Firestore value encoding, the HTTP client, and
  inventory workflows are separate modules. The workflows depend on the read or write operations
  of `TigertagInventoryClient`, so they can run without an HTTP client or authentication state.
  A twin loads from its first chip, so that chip is written last and a failed write shows up again
  on the next load. Refreshed tokens are saved only while the same account is still signed in; a
  token lifetime that is missing or invalid counts as already expired, so the next call refreshes.
  The cloud client keeps each document as loaded (its Firestore `updateTime` and typed fields) and
  writes with that `currentDocument.updateTime` precondition, so a chip changed since the load fails
  with a "changed since it was loaded" conflict instead of being overwritten, and a create fails if the
  chip already exists. Firestore `FAILED_PRECONDITION` and HTTP 409 and 404 on a write all map to that
  conflict (`isWriteConflict`; a create says the chip "already exists"). Only `deleted === true` marks a
  record deleted; `deleted_at` is ignored on purpose, since every export carries `null` and no other
  meaning is documented. Values are written back in their original Firestore type (timestamps,
  references, geo points and large integers survive). The cloud load and apply workflows take an
  optional `AdapterRuntime` for the clock and ID generation. A
  color edit also updates `online_color`, the color lists and the RFID color bytes, each only where
  the record already has the field and in that record's own format (`#` prefix, case, alpha).
- 3DFilamentProfiles separates record mapping and validation, file loading, plan application, and
  CSV/JSON row serialization. Both output formats are derived from the same changed records.
  Record mutation and link writing share nested-property updates; CSV loss detection is independent
  of plan application and serialization. A new row follows the shape of real exports: `updated_at`
  is set, preferred temperatures are omitted when unknown, `empty_spool_weight` is `null` in JSON and
  empty in CSV, and the `short_code` is checked against every existing ID and short code so a create
  never overwrites a row. A Spoolstock link on an update is written as a `Lot:` line in the notes
  (any other note lines stay), unless the row already holds a different real lot number, which is
  kept with a warning. Duplicate IDs are warned about when the file loads.
- Spoolman separates file loading from file export. File exports and API writes share filament
  field classification, color parameters, default densities, and temperature averaging.
  `FilamentCatalog` owns vendor resolution and compatible filament reuse for one apply operation;
  spool updates remain in the apply workflow. Both accept only the client operations they need
  through `SpoolmanWriteClient` or a subset of that interface.
  The endpoint client delegates HTTP deadlines, authentication, response parsing, and browser
  request options to `HttpSpoolmanTransport` through `SpoolmanTransport`. URL and local-network
  rules live in the connection module; endpoint pagination and duplicate-ID checks remain in the
  client. Existing constructor arguments and client utility methods are preserved.
  Dotted-column coercion and merging live in `unflatten.ts`, separate from CSV/JSON parsing and
  spool validation. Existing file-loader exports still expose `unflatten`.
  Spool parameter builders and shared link extras keep API writes and file exports aligned.
  `filament-update.ts` handles shared-filament copying/reuse and unique-filament changes;
  the apply module retains write ordering, progress, logs, and completed-write counts.
  Spoolman stores the used weight and derives what is left, so a change to the initial weight alone
  also sends the current remaining weight, and a remaining-weight edit on a spool without its own
  initial weight also sends the weight its filament implies (initial weight is written first). A
  created spool with neither an initial nor a filament weight drops the remaining weight, with a note,
  because Spoolman would refuse the whole spool, and an update of a spool in that state drops it the
  same way. `extra` merges per key, so clearing the purchase date
  sends an explicit `null`. Writes ask `/info` whether the server is Spoolman-NG (it omits unset
  fields, so temperature ranges cannot be detected from filaments alone). A file export instead
  looks for the range keys: Spoolman-NG's own export always writes the `settings_*_temp_*` range
  columns (null or empty when unset), so one filament carrying them marks the file and created
  filaments get range keys. An API-shaped NG file with no ranged filament cannot be told apart from
  upstream Spoolman; a range is then written as a single temperature with an export warning. Nozzle
  and bed temperatures compare with an inclusive 0.5 tolerance (`comparison/values.ts`), so 216
  and 215.5 are equal after Spoolman's integer rounding. Text over Spoolman's
  64-character limits is truncated with a warning, temperatures are sent as integers (filaments are
  matched on the integer values a write would store), and `archived: null` loads as not archived.
  Because a stored cut value must not look like a new disagreement, `valuesEqual` treats a Spoolman
  text value equal to the first 64 characters of a longer one as equal for location, lot number,
  name, material, vendor, and article number (not notes), so a second sync plans nothing. When a spool write fails after a vendor or filament was
  already created or updated, the error lists those writes.
- Spoolio separates schemas, material-preserving notes, common-model mapping, file loading,
  record mutation, and export assembly. The material-note rules are shared by reads and writes.
  A Spoolstock link in `batchNumber` is not a lot number; when a real lot number needs that field,
  the link moves to a `[Spoolstock link: id]` tag at the start of the notes, beside the material tag.
  Spoolio always stores numbers for price and remaining weight, so an unknown value is written as 0
  and reads back as 0 rather than unknown.
- Bambuddy separates common record validation and mapping, file loading, CSV export, and its HTTP
  client. API and file inventories use the same assembly function for spools and price warnings.
  `loadBambuddyInventory` accepts a `BambuddyInventoryClient`; `loadBambuddyApi` composes the default
  client and optionally accepts a fetch implementation. API writes (`applyToBambuddy`, taking the
  narrow `BambuddyWriteClient`) share `payload.ts` for field mapping: creates POST the spool, updates
  PATCH only the fields that moved against a fresh listing, and the archived flag goes through the
  archive/restore endpoints. Records whose ID is a CSV row number carry no `bambuddyId` and are never
  written. Writing needs an API key with the Manage inventory (`can_manage_inventory`) scope; the CSV
  path still only creates spools and warns about fields the importer lacks. A `weight_used` write
  also sends the spool's current `weight_locked`, because Bambuddy otherwise locks the weight and
  stops AMS sync. Loads and writes are refused when Spoolman holds the inventory, since Bambuddy's
  own spool table is then out of date (`usesSpoolman`). Extra gradient colors keep the stored token
  (alpha and case) when unchanged, and an unchanged color list sends no update.
- PrintStudio follows the Bambuddy layout (`types`, `map`, `load`, `client`, `api`, `payload`,
  `apply`, `export`, plus an in-memory `fake-server` for tests). Loading reads `GET /materials` (the
  list lives outside `/api`) with the trusted operator id in `x-operator-id`, or a saved JSON file;
  only `family: "filament"`, `unit: "g"` lots become spools and the rest are warnings. A lot holds a
  quantity on hand and a price per gram, so only brand, material, color name, colors and remaining
  weight are compared; initial weight and price stay unknown. A `spoolman-<n>` lot from the Spoolman
  source system sets `crossIds.spoolmanId`, so it matches automatically. PrintStudio owns the lots it
  synced: `applyToPrintStudio` creates local lots (`POST /api/materials`) and edits only lots whose
  `sourceSystem` is `local` (`PUT /api/materials/{id}`, `PATCH .../details` to clear brand or
  material, `POST /materials/{id}/adjust-stock` for the quantity), refusing everything else per
  change. The import file (`exportPrintStudio`) is `{ materials }` for PrintStudio's
  `POST /api/materials/import`, which validates every lot and creates them all-or-nothing; it carries
  creations only, and its placeholder `id`/`sourceSystem` are ignored by PrintStudio and exist so
  SpoolSync can read the file back. Only the CLI is wired for the API (`apiClients: ["cli"]`).
- Filadex separates file loading, common-model mapping, record mutation, export assembly, and API
  loading. File exports and API writes use the same record mutation functions. API writes accept
  the narrow `FiladexWriteClient` interface. `printTemp` can end in a bed temperature
  (`215°C / Bed 60°C`), which is not read as a nozzle value and is kept on writes. A failed login
  shows the server's message, such as `PASSWORD_CHANGE_REQUIRED` or an unverified email.
- FilamentDB separates file loading, common-model mapping, record mutation, export assembly, and
  API loading. File exports and API writes share the record functions; writes accept only the
  list/save operations of `FilamentDbWriteClient`. `deleted` is FilamentDB's recycle bin, so it is
  read but never written and `archived` is not compared. With user management on, a missing or
  expired token gets a 200 with only public spools, so the client checks sign-in before listing; the
  check is a `POST /api/sync` probe: it is the only route that answers 401 before doing disk work and
  is covered by CORS (`/api/auth/*` sends no CORS headers). A 401 means the token was
  refused; any other non-2xx answer or a network failure stops the load with "Could not verify the
  FilamentDB sign-in", rather than skipping the guard. After a valid token the upstream handler scans every spool even
  when nothing changed, so the probe is not free on a large library. A client remembers a passed check for 60 seconds (injectable clock), so an apply and its reload share one client and probe once, while a token that expired during a long run is caught by the next read. A failed check is never remembered. FilamentDB rejects a spool without a type, so an emptied
  material keeps the old value with a warning.
- Filament DB (`filamentDbApp`, hyiger/filament-db, not the FilamentDB above) embeds spools in
  filaments, so `map.ts` turns each spool into one record, resolving variant inheritance and
  subtracting the empty-spool weight; `load.ts` reads a snapshot or filament list and drops trashed
  rows; `client.ts` is CLI-only because the server rejects cross-origin browser calls. Every
  compared field maps somewhere except the barcode (Filament DB has none) and a second bed
  temperature. `records.ts` holds the one mapping from a field change to a filament patch (brand,
  material, color, diameter, density, temperatures, net and empty-spool weights, cost per kg) and a
  spool patch (remaining weight, purchase date, retired, location, label); `apply.ts` sends the
  filament PUT first, because the spool's remaining weight is converted with the empty-spool weight,
  and `export.ts` applies the same patches to a copy of the snapshot, keeping trash and other
  collections. Filament fields are shared by all of a filament's spools, which the log says. A new spool is added to the single existing
  variant or standalone filament that matches its brand, material, color and name (`target.ts`);
  templates are never targets, since Filament DB refuses spools on them, and no match or several
  matches fail that change rather than guess. Filaments themselves are never created. `csv.ts`
  reads the per-spool CSV and `export-csv.ts` writes the changed spools back in the columns the
  spool importer upserts by `spoolId` (spool fields only; filament-field changes are reported, as
  are retired flags, which the importer ignores). The filament CSV/XLSX exports carry no spool data.
  CSV rows are matched by vendor and name. Spool labels and lot numbers over 200 characters (Filament
  DB's limit) are never sent: an update leaves the field unchanged with a warning and a create omits
  it, on the API and in the CSV alike. A CSV spool name loses its parent filament's name as a prefix
  only when a separator follows it ("PLA+ Red" is not "PLA" plus "+ Red"). A filament shared
  by several spools in one plan that want different filament-field values fails clearly instead of
  letting one win. The spool is re-read just before writing, so a spool deleted since the load fails
  with a reload message. A failure after the filament PUT notes that the filament change was
  already written.
- OpenPrintTag database (reference data, not an inventory service) is a git repository of YAML with
  no bulk export. `core/reference/openprinttag.ts` joins its brands, materials and packages into one
  flat record per package; `tools/openprinttag-to-reference.ts` builds that JSON from a local clone,
  and it loads as a reference file with the "OpenPrintTag database" preset
  (`OPENPRINTTAG_MAPPING`). It states no price or empty-spool weight, so neither is mapped.
  It is also a built-in, snapshot-only provider (`snapshotOnly`): no browser-fetchable address exists,
  so `tools/reference-snapshot.ts` downloads the repository tarball at build time
  (`reference-snapshot/openprinttag-source.ts`, Bun YAML), writes `apps/site/public/reference/openprinttag.json`,
  and uses the latest commit as the change token. A site built without it reports that and points to
  the converter.
- FilaMeter separates document contracts, mapping, file loading, document mutation, and export
  assembly. The exporter retains backup metadata and non-filament documents while replacing only
  changed filament documents. FilaMeter requires a material and a filament name, so an emptied one
  keeps the old value with a warning, and a nameless create is named "Imported Filament". FilaMeter has
  no unknown weight (its migration turns a null `total_weight` into 1000 g), so an unknown weight on a create is
  written as a full 1000 g spool with a warning (an existing spool's weight is left unchanged with a
  warning). That 1000 g cannot be marked as a placeholder (the
  schema allows no extra field), so it reads back as a measured weight; known limitation: do not sync
  such a spool's weight to other services.
- SpoolMaster, Spool Hoarder, Spool, and SpoolKeep are read-only file sources, each with load and
  map modules. SpoolMaster's `.xlsx` export is read as bytes through `file-formats/xlsx.ts` and
  `file-formats/zip.ts` (stored and deflated entries, CRC-verified, via `DecompressionStream`); binary
  sources are listed in `BINARY_SOURCE_IDS`, and `loadInventoryFile` accepts text or bytes. Browser and
  CLI inputs choose bytes or text from `isBinarySource`. SpoolKeep expands its spool counts into
  individual spools (checking the total before expanding, so a huge count cannot exhaust memory),
  and Spool Hoarder detects its inventory or HueForge layout from the headers. SpoolMaster rejects a
  sheet whose numeric columns it reads (weights, remaining, price, price per kg, diameter,
  temperatures) collapse to the same name (for example "Remaining (g)" and "Remaining (%)"); other
  duplicate columns keep the first. Numeric dates use the workbook's 1900 or 1904 date system.
  The fictitious February 29, 1900 is imported as a missing date.
  Its remaining percentage is read as points when above 1 and as an Excel fraction from 0 to 1, which
  is reported as ambiguous because it could be a literal 0.5%. Spoolio, Spool and SpoolKeep JSON loads
  (and file detection) strip a UTF-8 BOM (SpoolApp strips it too, and skips a later duplicate ID with a warning), and Spoolio, 3DFilamentProfiles and Spool warn when an ID
  appears twice. `toNumber` (`normalize.ts`) reads a decimal comma ("12,99"), thousands groups ("1,500",
  "1,234,567") and "1.234,56" / "1,234.56"; anything ambiguous ("0,500", "1,5000", "$12,99") stays
  unknown.

TigerTag file creation and Spoolio, 3DFilamentProfiles, FilamentDB, and FilaMeter exports accept an optional `AdapterRuntime` for
clock and ID generation. Production callers use the default runtime; tests can supply deterministic
values without replacing global functions. These interfaces use constructor or function injection;
there is no container or service locator.

`core/compare.ts` remains the public comparison and change-planning entry point. Its implementation
lives under `core/comparison/`: shared contracts, service field policies, value equality and
formatting, group comparisons and resolutions, and plan construction. Internal modules import
each other directly so the public re-export module does not introduce runtime cycles.

## CLI workflow and matching

The CLI entry point handles process arguments, version output, and error reporting. Argument
parsing, cross-option validation, help text, and match-pair syntax live in separate modules behind
the existing `args.ts` imports. `runWorkflow` composes input loading, pure plan construction, export
preparation, writes, and reporting. It receives `CliDependencies` for file reads, adapters, path
validation, staging, and remote services, and `CliOutput` for output and exit status.

Each `RemoteService` binds a source and label to load/apply operations. The default registry resolves
credentials lazily in the original service order. Exports are still serialized and validated before
staging, remote writes run before staged files are committed, and `executeWrites` retains partial
results and attempts cleanup on failure. JSON output suppresses progress messages.

`core/match.ts` preserves the public matching API while delegating to `core/matching/` modules for
contracts, stable record/group keys, source-constrained groups, identity claims, similarity scoring,
and suggestion selection. Identity claims remain all-or-nothing and prefer loaded native records;
confirmed pairs are processed before fuzzy suggestions. Stable traversal and candidate ordering
retain deterministic ties. An optional `MatchingPolicy` supplies fuzzy scoring and its threshold;
the default retains the existing rules. A policy cannot bypass source uniqueness, rejected pairs,
or the rule that suggestions do not themselves merge groups. Record IDs may contain `|` and `,`, so
`pairKey` escapes `|` and `%` inside each record key (ordinary IDs stay readable) and `splitPairKey`
reverses it; a confirmed pair that is not two records is reported in `problems` instead of being
dropped, and the CLI validates `--confirm`/`--reject` with the same split. Identity claims are
ordered by UTF-16 code units (`compareText`), not the host locale, so cross-ID linking gives the same
groups on every machine.

`toDate` reads free-text dates (such as "March 5, 2024") without shifting the day: text with no zone is
read in the host zone and its local year, month and day are kept, while text with an explicit zone
(`Z`, GMT/UTC, a US zone abbreviation or a numeric offset after a time) names one instant, so its
UTC date is used.

The public `workflow.ts` imports delegate to `workflow/sources/load.ts`, `workflow/export/export-inventory.ts`, and shared
export contracts. Loading retains BOM, empty-file, SQLite, and duplicate-ID validation. Exporting
retains capability, source, and planned-change validation before invoking a lazy adapter import.
Ordinary JSON adapters share export-envelope mapping, while format-specific counts, warnings,
media types, and alternate CSV files remain explicit.

The social-card generator keeps browser rendering and image encoding in its entry script, with HTML
and styles under `tools/social-card/`. Template extraction preserves generated HTML; PNG and AVIF
encoding options and output locations remain the same. Both output directories use one encoding
loop.

`tools/check-ref.ts` composes a read-only reference audit through injected file listing, file reads,
and output functions. Modules under `tools/reference-checks/` handle metadata comparison, conversions,
field edits, repeated round trips, equivalent CSV/JSON files, and reporting. Checks are counted as
they complete, so a later failure retains prior progress. Synthetic runner tests cover this behavior
without requiring personal files from `ref/`.

## Inventory lifecycle

1. Load a service export with `loadInventoryFile`, create an empty writable target with
   `createEmptyInventory`, or fetch a supported API. Load results retain source data needed for export.
2. Match normalized spools using native and cross-service IDs. Similar records become suggestions
   that require confirmation. Unsupported fields are excluded from service comparisons.
3. Resolve field differences and select creation targets. `planSync` produces changes for each
   service; pending suggestions prevent duplicate creations. Rebuild plans after inventory changes.
4. Export with the target's load result, or apply through a supported remote adapter. Review
   warnings when an output format cannot preserve a field. Refresh remote inventories after writes.

Spoolstock is read-only. The browser supports direct Spoolman, TigerTag, FilamentDB, and Bambuddy
writes; the CLI's direct API connections add Filadex and Filament DB (hyiger/filament-db). Filadex needs
a cookie login and sends no CORS headers, so it is CLI-only. Filament DB's guard rejects any
cross-origin browser request (it sends no CORS headers either), so it is CLI-only too. Other writes use
exported files.
See the [service table and limitations](../README.md) for format-specific behavior.

Export serialization does not itself write files. The CLI stages exports before remote writes
and commits files by rename. Multiple files and remote updates do not form a single transaction;
see the [CLI guide](../packages/spoolsync-cli/README.md) for partial failures and recovery.
Remote helpers report completed writes through `ApplyReloadError` if a subsequent refresh fails.
The CLI retains logs from earlier services when a later apply or refresh fails, skips file commits,
and cleans staging. The browser retains completed-write entries alongside the refresh failure
warning without persisting an unrefreshed inventory. After such a reload failure the service's API
snapshot and plan choices are dropped (`ApplyContext.invalidate`), so the service must be loaded
again before another Apply; otherwise the stale plan would repeat creates.

## Browser data

SpoolSync has no inventory backend or database of its own. Connections go directly from the
browser to the selected services, so local network access and CORS configuration matter.
Browser storage holds session data and preferences. Tokens may persist when the user chooses
to remember a connection or stay signed in; TigerTag passwords are not stored.

Storage is split by feature rather than behind one entry point: `apps/web/src/features/insights/browser-storage.ts`
holds safe storage access, `apps/web/src/features/sources/inventory-storage.ts` the inventory snapshots,
`apps/web/src/features/review/match-decision-storage.ts` the match choices, and
`apps/web/src/features/sources/api-connection-storage.ts` (with the per-service modules beside it) the
service credentials. Shared invalidation (`apps/web/src/features/sources/invalidate-inventory.ts`) clears API
snapshots and match state when credentials change, while retaining file snapshots. A connection change also raises the request
API floor of every browser-capable service, so an in-flight API load for the old connection is
rejected while an in-flight file load still completes. Failed snapshot persistence removes stale
data; unavailable browser storage remains safe to access.

`apps/web/src/features/settings/saved-data.ts` is the public entry for the saved-settings features. Beside it,
`groups.ts` lists and forgets what is stored (including the AI assistant settings and chat, the drying log and
recent commands, which are never exported), `portable.ts` holds the rules for what may move between
browsers, and `settings-transfer.ts` and `backup.ts` are the two file formats built on those rules.
Forgetting everything also clears the saved light or dark theme and returns the app to the system preference.
Settings search stays fixed alongside its shortcuts. On narrow screens the shortcut row scrolls
horizontally while the search field and match count stay visible. Jumping to a section moves
keyboard focus to its heading and scrolls it into view below the sticky bar.
The shell’s What’s new shortcut opens the release notes panel and moves focus to its heading.

## Website content and styles

CLI page sections live under `apps/site/src/components/cli/`, with static reference data separate from the
interaction script in `apps/site/src/features/cli-docs/wire-cli-page.ts`. Source and comparable-field lists come from core.
Homepage data and the resource archive hero have dedicated modules. Blog pages share descending
publication ordering, and `post-metadata.ts` supplies article dates, topics, and structured data.

`apps/site/src/styles/global.css` retains Tailwind setup and imports theme, base, table, effect, form,
accessibility, and prose styles in their original cascade order. Preserve that order when editing.
Long cohesive static data/templates and vendored components are intentionally kept intact.

## Verification

Shared package tests cover matching, planning, adapters, and workflow behavior. Browser-oriented
tests live beside their code in `apps/site/`, `apps/web/`, and `packages/spoolsync-web-shared/`, with their environment configured by `tests/setup.ts` and `bunfig.toml`.
CLI integration tests exercise the built JavaScript under Node. Playwright runs against the built
site through `astro preview` on port 4324. See [CONTRIBUTING.md](../CONTRIBUTING.md) for commands.

The Sync sticky bar (`apps/web/src/features/review/jump-bar.ts`) shows `Pending matches (N)` next to the ready-changes count, with
"Review matches" and "Jump to apply" links that each hide while their target is on screen.

## Sync review tools

- **Match review.** `packages/spoolsync-core/src/workflow/sync/review-queue.ts` is the pure order of the one-at-a-time review: pairs keep
  the order they had when it started, a skipped pair stays pending and is offered again after the
  rest, and a pair that returns after an undo becomes current. They are ignored while typing in a
  field (`isTypingTarget`) or while a dialog is open. Focus moves to the new pair's heading after
  each action, and `#review-live` announces the result. The sticky bar's "Review matches" link
  starts the review.
- **Pair comparison.** `comparePair` in `core/comparison/pair.ts` compares the fields that identify
  a spool with `valuesEqual`, and marks fields a service cannot store as not comparable instead of
  different.
- **Plan preview.** `changeParts` and `omitExcluded` in `core/comparison/exclusions.ts` name each
  excludable part of a planned change (a field of an update, its link IDs, or a creation) and
  remove excluded parts from a plan. `SyncSession` keeps the excluded keys in its undo history but
  not in browser storage, so a reload includes every change again. The apply view draws the
  collapsible preview from the full plan and gives everything else (counts, Apply, downloads, the
  sticky bar) the filtered plan.
- **Copy as CLI command.** `deriveCliChoices` (`@spoolsync/core/cli-choices`) finds the
  `--resolve`, `--create-in`, `--confirm` and `--reject` options nearest to the plan and counts
  changes the command would add or miss, using `resolutionsFromChoices`, which the CLI also uses to
  build its plan. `packages/spoolsync-core/src/workflow/sync/cli-command.ts` formats the invocation with placeholders for files, URLs and
  the output folder; tokens are never included, only the environment variable the CLI reads. The
  CLI chooses one source per field for all spools and cannot skip single changes, so the page
  states when the command differs from the plan.

## Inventory insights

Three report-only checks run over the loaded inventories. None of them modifies, merges, or
exports anything.

- **Rules** live in `packages/spoolsync-core/src/workflow/` and are exported from `workflow.ts`:
  `health/duplicates.ts` (likely duplicates within one service), `health/health.ts` (missing fields and
  impossible weights), `insights/changes.ts` (per-spool fingerprints and the diff between two loads), and
  `spool-key.ts` (the `source:id` key shared by all three). They are pure functions with
  deterministic ordering; internal modules import each other directly.
- **Duplicates** are only sought inside one service; cross-service pairs remain Sync's
  job. Brand, material, and colour family must agree, remaining weights must be near-identical
  (within 5 g or 2%), and the name, purchase date, or lot number must also match. Archived and
  active spools are never paired. Each group carries plain-language reasons that hold for every
  linked pair.
- **Health** flags no remaining weight, no color, brand, material, or location, negative or
  non-finite weights, and remaining weight above the full weight. `null` stays "unknown" and zero
  is a valid weight.
- **Changes since last time** compare a reloaded _file_ with a compact snapshot kept in
  `localStorage` under `spoolsync:inventory-snapshots`: per service, `[id, remaining grams, name]`
  for each spool, never the full record, notes, prices, or cross-service ids.
  `apps/web/src/features/insights/snapshot-storage.ts` validates the entry on every read and caps it at 2000
  spools per service and about 400 KB in total; an inventory over the cap is not remembered, and the
  panel says so, rather than storing a partial snapshot that would later report spools as added.
  A repeated spool id is stored and compared by its first entry.
  API loads and sample data neither read nor write snapshots. The comparison result is held in
  memory (`LoadInsights`) and dropped when the service is unloaded or replaced by a newer load.
- **Watchlist** pins are `source:id` keys in `spoolsync:watchlist` (validated, capped at 200).
  If a pin or unpin cannot be saved, the app keeps showing the stored watchlist.
  A pinned spool whose weight dropped in the latest reload is highlighted in the table and listed
  in the watchlist panel with the text "Dropped N g", not by colour alone.
- **Saved data**: `apps/web/src/features/settings/saved-data.ts` lists both keys as "Previous inventory summaries" and
  "Watchlist" so the app's Settings can show and forget them. The watchlist is portable in a
  settings export and validated on import; snapshots hold inventory contents and are excluded.
- **Browser wiring**: `LoadInsights` (`apps/web/src/features/insights/load-insights.ts`) receives its storage as an
  `InsightsStorage` interface, recomputes reports on each render, and owns the table filter
  (duplicates, watched, or one health check). `inventory-table.ts` renders the filter chips (`aria-pressed` buttons) and the Watch toggles.
  Files report completion through the optional `LoadContext.fileLoaded` callback, called only after
  the inventory passed the request-revision check and was stored.

## Labels, trend and cost charts, and the installable app

**Labels.** `apps/web/src/features/workshop/qr.ts` is a self-contained QR encoder (byte mode, error correction level M,
versions 1 to 10, so up to 213 bytes), with no dependency and no network. `apps/web/src/features/workshop/labels.ts`
holds the pure rules: size presets, which spools are selected (all, those the table shows, or running
low; one label per linked spool by default), the label model, and the QR payload. The payload is only
`<service>:<id>` (for example `spoolman:12`), never names, weights, URLs, or credentials. The sheet is
`display: none` otherwise, so Sync printing is unchanged. Labels are fixed black on white so codes scan
from either theme. The last size and selection are remembered under `spoolsync:label-options`.

**Trend.** Inventories live in session storage and clear with the tab, so the trend keeps only totals.
Each file or API load records `(timestamp, totalGrams, spoolCount)` per service in
`spoolsync:stock-history` (`apps/web/src/features/insights/stock-history-storage.ts`). Entries are validated on every
read and capped at 120 points per service. Revisiting an inventory keeps one reading per service
and timestamp. The six-hour window for unchanged totals is measured from the preceding reading.
Sample data is not recorded. `packages/spoolsync-core/src/workflow/insights/stock-trend.ts` sums each
service's latest point at every moment, so a spool listed in several services counts in each, as in
the by-service chart. `apps/web/src/features/insights/stock-history-storage.ts` owns persistence. The history is a
"Stock history" group in `apps/web/src/features/settings/saved-data.ts`, so it can be forgotten, exported, and imported with the
other portable settings (imports are validated).

**Cost per kilogram.** `CommonSpool.price` is a whole-spool purchase price in the service's own
currency. `costPerKg` in `@spoolsync/core/workflow` divides total price by total full weight per
service, material, or brand (linked spools counted once for the last two) and reports how many spools
could not be priced. When nothing carries a price the chart says why instead of hiding. There is no
currency conversion.

**Installable app.** Only the app (`apps/web`) is a PWA; the website has no manifest, service worker or offline page. The app's
`public/manifest.webmanifest` and icons make it installable. `apps/web/vite.config.ts` writes `dist/sw.js` from the
`apps/web/public/sw.js` template after the build, filling a content-hash version and the precache list
(`apps/web/src/features/offline/precache.ts`, built on `tools/pwa/service-worker.ts`). The worker only handles same-origin
GET requests, so cross-origin requests bypass it; responses with `Set-Cookie`, `no-store`, or an `Authorization` request are never
stored. Pages are network-first with the saved copy as fallback; hashed files are cache-first; each build uses its own cache
name and `activate` deletes older ones. A new worker waits: `packages/spoolsync-web-shared/src/features/offline/install-controller.ts`
shows "Reload to update" (`PwaStatus.svelte`), which posts `SKIP_WAITING`, and the page reloads once the new worker controls it.
The Install action appears on `beforeinstallprompt`, and an indicator shows when the browser is offline. The worker registers only
on production HTTPS hosts (`apps/web/src/features/offline/register.ts`), never on loopback.

**Cache headers.** Cloudflare applies every `apps/site/public/_headers` rule that matches a path and joins a
header set by more than one with a comma, so the catch-all `/*` rule sets only security headers: a
`Cache-Control` there would be appended to the specific rules. HTML and other assets keep the static
assets default, `public, max-age=0, must-revalidate`. `/_astro/*` and the self-hosted fonts under
`/fonts/*` are immutable for a year, and `/reference/*` is cached for an hour with
`stale-while-revalidate`.

## Spool drawer, saved views, and reorder list

The spool drawer (`SpoolDrawer.svelte`, domain logic in `packages/spoolsync-core/src/workflow/insights/spool-detail.ts`) shows one
spool across services. `findSpoolDetail` uses Sync's matching (`findMatchesCached`, honouring saved
answers) to collect every loaded record of the spool, then `detailRows` lays out each field by
service and flags rows where the services disagree. History is only what is actually stored: the
weight change since the previous file load and the last few per-service totals from stock history.
"Mark as different" writes the pair to the shared match decisions (`markDifferent` removes an earlier
"same" answer), which only stops suggestions.

A view is a named
`ViewSettings`: search text, running-low, insight filter, sort, grouping, a material substring, and a
minimum and maximum remaining weight in grams (always grams, whatever the display unit; spools with
no weight fail any weight bound). Views live under `spoolsync:saved-views`
(at most 30, names unique ignoring case, 60 characters), are sanitized on every read, and are part of
the Preferences group in Saved settings and settings export. Grouping inserts a header row per group
and keeps the chosen sort inside each group. If storage is blocked the panel keeps the views for the
visit and says so.
Shared views apply when opened in the current Inventory tab and clear any previous source filter,
since source filters are not part of the link. The app consumes a valid link once spools are loaded.

Built from core's
`reorderItems`, so it uses the same low-stock rule and linked-spool matching as "Copy reorder list".
Only finite remaining weights count toward low stock. The browser reports a save failure when an
override would exceed the stored rule limits. The reorder list groups brands case-insensitively
and keeps unbranded spools in a separate group at the end. Shop links come from `packages/spoolsync-web-shared/src/features/affiliates/`, the
site's affiliate programs; they exist so the site earns, so there is no visitor setting for them (the
older custom shop address was removed, and the panel forgets its `spoolsync:shop-template` key).
`buyLinks({ brand, material, color })` asks every program in `AFFILIATE_PROGRAMS` (`index.ts`) for a
link: a program is either a maker's own store for named brands (matched ignoring case and
punctuation, so `SUN-LU` is SUNLU) or a general shop (`brands: "any"`), and the maker's store comes
first, so a SUNLU spool lists SUNLU then Amazon. Links on the page are on-site
`/go/<program>/<brand>/<material>/<color>` paths (`redirect.ts`; `_` is an empty part, and there is no
query string), never the shop address, so the affiliate parameters do not appear in the DOM, the CSV
(`search_url` is the absolute `SITE_URL/go/…` link) or copied text. The on-demand route
`apps/site/src/pages/go/[...program].ts` (`affiliateResponse`) calls `resolveRedirect`, which rebuilds the shop link
with the program's own `link()` and answers `302` with `no-store`; an unknown program or a malformed
path goes to `/`. Amazon's store comes from the request's `Accept-Language`. Parts are encoded by
`encodeURIComponent`, links open with `rel="noopener noreferrer sponsored"`, and only brand, material
and color are in a link; nothing from the inventory is sent until the visitor clicks. **Adding a program** is one entry: for a Shopify-style
store call `searchStoreProgram` (`stores.ts`) with the brands, origin, the affiliate parameters, the
disclosure and optionally a coupon, then add it to `AFFILIATE_PROGRAMS`. The panel shows each used
program's disclosure once and a coupon next to its link, the CSV's `search_url` is the first link,
and `pages/privacy.astro` lists the programs from the same array. Amazon (`amazon.ts`) picks its
store (`AMAZON_STORES`: .com, .ca, .co.uk, .de, .fr, .it, .es, .nl, .pl, .se) from the browser's
languages (`detectAmazonStore`: country first, then language, else .com) and adds the tracking tag;
SUNLU, OVERTURE and AMOLEN search `store.sunlu.com/search`, `overture3d.com/search` and
`www.amolen.com/search` with their referral and campaign parameters. Polymaker (also matched by its
PolyTerra, PolyLite and Panchroma names) goes through `shop.polymaker.com/discount/SPOOLSYNC`
(`discountPath`), which applies the code and forwards to the page in `redirect`; the search words stay
a top-level `q`, because Shopify drops a query nested inside `redirect`. SUNLU and Polymaker show a
coupon code. The CSV
neutralizes cells that start with a formula character like `combinedInventoryCsv` does. The printable
view builds a plain `#reorder-sheet` and sets `body.printing-reorder`, which `print.css` uses to print
the sheet alone, as it does for labels.

## Bulk edits, history, and touch review

**Bulk edits.** Core `core/comparison/edits.ts` defines `BulkEdit` (`location`, `note`, `tag`,
`remainingWeight`; a property left `undefined` is not edited, `null` clears the field, so only an
explicit clear writes an empty value) and its sanitizer. `remainingWeight` is a finite number of
grams from 0 to `MAX_EDIT_GRAMS`; it can set a weight but never clear one, and it is not in the
bulk-edit form: only the weigh-in calculator stages it (see "Inventory
tools" below). Like the other keys it is written only to services whose adapter stores
`remainingWeight` (`SOURCE_FIELDS`), is compared with the field's usual tolerance, and shows in
`describeBulkEdit` as `remaining 320 g`. `buildPlan` and `planSync` take an optional map of edits by group
id: an edit overrides the resolved value for `location` and `comment` before the usual
`SOURCE_FIELDS` check, so a service whose adapter has no place for the field is skipped, unknown
fields and warning text are untouched, and created spools carry the edit too. A tag is a `#tag`
word added once to each member's own note (services keep no separate tags), after any note
replacement. Without edits the plan is identical, so the CLI is unchanged. `reconcileBulkEdits`
carries edits across groups that grow or merge (merged groups keep only parts that agree).
`SyncSession` owns the edits and the selection (selection is per visit; edits are in the undo history
and saved per tab in `apps/web/src/features/review/bulk-edit-storage.ts`, cleared with the resolutions when a connection
changes). The plan preview marks fields that came from a bulk edit and can clear one per spool, and
because the same plan feeds Apply, downloads and the CLI-command check, they all see the edits.
"Copy as CLI command" cannot reproduce a bulk edit and says so through its existing caveat.

**History.** `apps/web/src/features/sync-history/history-storage.ts` keeps the last 100 applies and downloads under
`spoolsync:sync-history`: time, service, API or download, planned updates and creations, succeeded
and failed counts, and a short control-character-free error. Entries are sanitized on every read and
never hold spool details. `ApplyController` (fifth constructor argument) and `DownloadController`
(`record` dependency) call it when a run finishes; a cancelled or refused apply records nothing, and
a failing recorder never hides the result.

**Rollback files.** Before an API write, `ApplyController` (sixth constructor argument, a
`RollbackHook`) builds a `spoolsync-rollback` JSON document (`workflow/rollback/rollback.ts`, `buildRollback`)
and saves it through the browser's download. It lists, per spool, each changed field's earlier value
(`before`) and the value written (`after`), plus a one-line description of every spool that was
created; never the whole inventory. It is saved after the write is confirmed and before anything is
sent; if it cannot be saved nothing is written and the person is told how to turn the file off. The
checkbox on the Apply step ("Save a rollback file before writing to a service", on by default) is the
`rollbackBeforeApply` preference; file downloads need none, since the original file is the person's
own. "Roll back a sync" (`RollbackFileReview.svelte`) reads such a file (`parseRollback` refuses anything
that is not version 1 JSON for a writable service and drops malformed entries) and `planRollback`
compares it with the service's current inventory: a field is put back only while it still holds the
value that was written, so later edits are never overwritten; fields that changed again, spools that
are gone and fields already at their earlier value are listed and left alone. What remains is an
ordinary `PlannedUpdate` list that goes through the same confirmed `ApplyController.run` (identity
check, confirmation, history, and a rollback file of its own). SpoolSync never deletes spools, so
created spools are listed to delete by hand, and cross-service ids that were stamped are not removed.

## Command palette, display units, and import reports

The app has a command palette (Ctrl/Cmd+K) built on the ranking in
`packages/spoolsync-web-shared/src/features/command-palette/rank.ts`: normalized (accent- and case-insensitive) fuzzy scoring in which every
word must match, title matches count double, and ties keep their original order. The app's commands are in
`apps/web/src/features/command-palette/commands.ts`.

`packages/spoolsync-web-shared/src/features/units/units.ts` stores the weight unit (g or oz) and a price display symbol under
`spoolsync:display` and fires `spoolsync:display-changed`. Weights are always stored and computed in
grams. The currency setting is only a display symbol: prices stay in each service's own currency and
are never converted.

`buildImportReport` (core `workflow/sources/import-report.ts`) classifies a `LoadResult`'s existing warnings
into skipped rows (with row or record location and reason), values the importer filled in, and
file-wide notes, and counts rows read. It only reads warnings, so adapters, warning text, and the
`LoadResult` shape are unchanged.

## Data cleanup

Core's cleanup engine (`core/cleanup/`, public entry `core/cleanup.ts`) is pure and deterministic: it
reads `CommonSpool` records and returns proposals and warnings, and never changes a spool. A rule is
`{ id, label, description, run }`. Rules run in a fixed order (`CLEANUP_RULE_IDS`: whitespace,
casing, vendor-alias, material, material-variant, diameter, color-hex, price, weight, temperature,
barcode, date) and each sees what the earlier ones produced, so a field ends with one proposal whose
`before` is the stored value and whose `after` is the end of the chain. Turning a rule off removes its
step. A proposal carries `id` (`source:sourceId#field`), spool key, field, before, after, the deciding
`rule` plus every rule that touched it, `confidence`, `reason`, an optional `bundle`, and `applicable`.

`rules.ts` registers the implementations from `text-rules.ts`, `measurement-rules.ts`, and
`format-rules.ts`. The registry follows `CLEANUP_RULE_IDS` for execution order. Shared construction
of rule steps and warnings lives in `rule-output.ts`.

- **safe** means only form changes (case, spacing, punctuation, a format with one reading, rounding
  noise); **review** means a judgement (alias, unit conversion, `Nylon` to `PA`, a snapped
  diameter, a finish moved from material to name, a reversed temperature range). Bundled proposals
  (a finish moved to the name; swapped min/max temperatures) share the most cautious confidence and
  are accepted or rejected together.
- Casing only rewrites text that is entirely one case, so `PolyMaker` and `eSUN` are never
  "fixed" by it. Brand spellings come from `vendors.ts` (an extensible alias table matched ignoring
  case, accents, punctuation and legal suffixes; `CleanupOptions.vendorAliases` overrides it) and
  material words from `materials.ts` (`PLA+`, `PETG-CF`, `ABS-GF`, `PA12`, `TPU 95A`; unknown or
  blended materials are never touched).
- Prices, weights, diameters, temperatures, colors, barcodes and dates are parsed by `numbers.ts`,
  which returns `null` rather than guessing (`1.299` with no decimal context is flagged as
  ambiguous and needs review). Colors are written `RRGGBB`; an alpha channel is dropped, with review
  when it was not fully opaque. Currency is read but SpoolSync stores only the amount.
- Values that look wrong but have no single fix (negative or zero price, remaining above full,
  a net weight under 10 g that looks like kilograms, odd diameters, temperatures out of range,
  spreadsheet-mangled barcodes, future purchase dates when `today` is given) are `warnings`, never
  proposals. Empty strings and `null` are never converted into each other, notes keep their line
  breaks, and the engine reads no field outside `COMPARABLE_FIELDS`, so unknown source fields and
  cross-service IDs stay untouched.

Accepted proposals reach the plan through a sibling of bulk edits, `RecordEdits`
(`comparison/record-edits.ts`): field values keyed by record key (`source:sourceId`) because a
cleanup belongs to one service's record, not to a matched group. `buildPlan`/`planSync` take it as an
optional last argument. A record edit fills a field only when the person has not resolved that field,
is written only where the service is writable and stores the field (`SOURCE_FIELDS`), and is
compared exactly (`strictValuesEqual`), because the comparison's `valuesEqual` ignores case and spacing
and would otherwise drop `esun` to `eSUN`. A bulk edit tag is added on top of a cleaned note.
`AcceptedCleanup` (`spoolKey`, `field`, `before`, `after`) is what is stored; `recordEditsFromAccepted`
drops entries whose spool is gone, whose value changed since, or whose service cannot take the field.
`workflow/health/cleanup.ts` reuses the duplicate detection on a copy with accepted changes
applied and reports groups that only appear afterwards (report only; nothing is merged).

It reads and writes storage through a
`CleanupStore`: rule toggles in `spoolsync:cleanup-settings` (localStorage, a preference), accepted
changes in `spoolsync:cleanup-accepted` (sessionStorage, like the Sync choices), both through
`apps/web/src/features/cleanup/cleanup-storage.ts` and registered in `apps/web/src/features/settings/saved-data.ts`. Choices for services that are
not loaded right now are held, not discarded. Weights and prices are shown with `packages/spoolsync-web-shared/src/features/units/units.ts`. The plan includes accepted changes through `acceptedRecordEdits`, and each can still be left out like any other.

In the CLI, `--cleanup[=rules]` runs the engine over the loaded spools and passes the safe,
applicable proposals to `planSync` as record edits (`cleanup.ts`, `planning.ts`), so single-inventory
updates, exports and `--apply` follow the plan unchanged; `--cleanup-report[=rules]` prints every
proposal and warning and, on its own, plans nothing and accepts a single inventory (the `"inventory"` report gains a
`cleanup` object, as does the `"compare"` report). Rule lists share `parseRuleSelection`. Matching
still uses the values as loaded, so cleanup can change what a later run matches. Rules named in a
stronger layer (command line over `--config` over saved settings) replace those named in a weaker
one, since `--cleanup` and `--cleanup-report` share one rule set.

`--apply` can only come from the command line: `config.ts` rejects an `apply` key in `--config`, saved
settings and imported settings files, so a shared file can never switch writes on. Service URLs are
rejected, in options, config files and `--save-config` (where nothing is saved), when they carry a
credential: user info or a query parameter whose name contains token, key, secret, password, passwd
or auth (`url-credentials.ts`). `--show-config` shows command-line URLs with such values redacted.
A failure while restoring a rollback file, not only a reload failure, is raised with the rollback file
named, so the report still lists it.

## Reference data

Reference data matches the loaded spools to a catalog of filaments (a file the person loads, or a
service they configure) to fill in what is missing, offer corrections, and check colors. Core's
`core/reference/` (public entry `core/reference.ts`) is pure and provider-neutral; it never changes a
spool and never knows a provider's wire format.

**Model.** `ReferenceFilament` is the one normalized record: vendor, product name, canonical material,
color name, `colorHex` (and `colorHexes` for multi-color), diameter, density, nozzle and bed
temperatures, net and empty-spool weight, list price, barcode, `https:` URL, provider id and label,
and the `attribution` and `license` strings that stay with every record. Values the source does not
state are `null`, never guessed. `mapping.ts` turns a raw record into it: a `ReferenceMapping` is
plain data (a records path, per-key lists of paths, a weight unit), paths are dotted with `[n]`
indexes, and keys match exactly and then ignoring case, punctuation and a unit in brackets. The
built-in `GENERIC_MAPPING` carries preset aliases for the documented reference-file schema
(`brand`/`vendor`/`manufacturer`, `material`, `color_name`, `hex`, `diameter`, `density`,
`nozzle_temp_min`/`_max` or a `nozzle_temp` range, `bed_temp_*`, `net_weight`, `spool_weight`,
`price`, `barcode`/`ean`/`upc`/`gtin`, `url`). `normalize.ts` reuses the cleanup parsers
(`parseWeight`, `parseTemperature`, `normalizeHex`, `parseMaterial`, ...): out-of-range values are
dropped with a warning, a finish such as "Silk" moves from the material to the product name, a hex
column is told apart from a color-name column, bare weights of 10 or less are kilograms, and ids come
from the source or a stable content hash (repeats get `#2`). `file.ts` reads JSON (a list, or an
object holding one, optionally with `attribution` and `license`) or CSV with the same mapping.
Cell extraction, color parsing and measurement parsing live in `cell-values.ts`, `color-cells.ts`
and `measurement-cells.ts` respectively.
`mapping.ts` exposes the mapping types, presets, validation and record paths from their respective
modules. `record-paths.ts` handles path parsing and record-list discovery.

**Matching.** `ReferenceCatalog` holds records in a fixed order (vendor, material, color name, name,
id) and indexes them by brand identity (cleanup's vendor-alias table, so `PRUSAMENT inc` finds
`Prusament`; extra aliases are an option) and by barcode. `match(spool)` scores each candidate out
of 100 with the reasons kept: brand 30, material 20 (a different polymer excludes the record, a
variant such as `PLA+` against `PLA` scores less), name 35 (Dice similarity on word sets, ignoring
case, order, accents, brand and polymer words), color 8, diameter and spool size as tie-breakers,
barcode 60. The result is ordered by score then id and has a status: `matched` (one candidate clearly
ahead, at least 75), `ambiguous` (rivals within 8 points), `suggested` (one weak candidate), or
`none`. Only `matched` is used unasked. Ambiguous and suggested spools wait for a person's choice
(a record, or "none of these"), which is stored and checked against the candidates on every refresh,
in line with "suggestions never merge groups automatically".

**Diff, policy and proposals.** `analyzeReference` compares the policy's fields for the selected
record: a field is `missing` (empty, or `0` for diameter, density, temperatures and weights, which
services store for "unknown"), `differs`, or `same` (case, spacing, word order, tolerances and a
color within the match threshold do not count). A `ReferencePolicy` lists the fields the reference
may touch and the subset that may replace an existing value; the default fills missing values only and
leaves out the brand (the matching key) and the price (what was paid is not a list price). Each
proposal has the cleanup proposal's shape (`id` `source:id#field`, before, after, confidence, reason,
`applicable` through cleanup's `canApplyCleanup`) plus `kind` (`fill` or `overwrite`) and the
reference id. A fill from a confident, unchosen match is `safe` (the CLI may apply it); everything
else, including every overwrite and any fill from a person's choice, is `review`. Accepted entries
are `AcceptedReference` values (`spoolKey`, `field`, `before`, `after`, provider, reference id);
`referenceEditsFromAccepted` drops entries whose spool is gone or changed or whose service cannot
take the field and returns `RecordEdits`, and `mergeRecordEdits` combines them with accepted
cleanups (later wins a shared field; reference data goes last).

**Color.** `core/color.ts` has CIEDE2000 (`deltaE2000`, `deltaE2000Lab`, tested against the pairs in
Sharma, Wu and Dalal 2005). `color-check.ts` classifies a distance: up to 2.3 is a match, up to 5
close, above 5 a mismatch; several colors compare pairwise and use the worst, and a different number
of colors is always a mismatch. A separate plausibility check uses `colorFamily`: a color word in a
name (`Red`, `Gold`, `Navy`) is checked against the hex's hue family with neighbor tolerance, so
`Red` on a blue hex is flagged and `Galaxy` or `Natural` (no color claim) are `unknown`. It is applied
to the spool's own name and hex and to the reference's, and a reference color that contradicts its own
name is never filled as `safe`.

**Providers.** `providers.ts` declares three providers, all `ready`. `file` reads a loaded file.
`openfilamentdatabase` and `filamentcolors` ship a verified endpoint, paging and `ReferencePreset`
(`defaults` on the provider; checked against the live APIs on 2026-11-04). A person can still
override the address or enter a JSON mapping in the panel; the verified mapping applies only to the
built-in address with no mapping entered.

- _Open Filament Database_ (https://openfilamentdatabase.org/docs, MIT, attribution appreciated)
  publishes static JSON with open CORS. SpoolSync reads the bulk file
  `https://api.openfilamentdatabase.org/json/all.json` (about 3.4 MB compressed, 16 MB raw) in one
  request. The file is relational (brands, materials, filaments, variants, sizes), so the provider's
  `prepareDocument` (`reference/ofd.ts`, `flattenOpenFilamentDatabase`) joins it into one record per
  size; the mapping (`OFD_MAPPING`) then reads brand, filament name, material, color name and hex
  (`color_hexes` for multi-color), diameter, density, nozzle and bed temperatures, net and empty
  spool weight (refill sizes claim no spool) and the GTIN. It states no list price or product page.
  About 24,000 records fit the browser cache because it uses IndexedDB (see below).
- _FilamentColors_ (https://filamentcolors.xyz/api/, open CORS, data license not stated, shown as
  such) is a paged list at `/api/swatch/?page_size=100` (page size 100 is its maximum; 23 requests,
  followed by the `next` link). A swatch is one measured product color: brand, material
  (`filament_type.name`), color name, `hex_color` and a purchase link. It carries one typical
  temperature per filament _type_, not per product, so temperatures stay unmapped rather than
  presented as the product's. It states no weight, diameter or barcode.

**Snapshots and update checks.** Neither service should be asked for its whole catalog by every
visitor, so the catalog is kept in three layers, newest data first:

1. _Build time._ `bun run snapshot:reference` (run by `bun run build`; `tools/reference-snapshot.ts`
   and `tools/reference-snapshot/build.ts`) fetches both catalogs with the same core code and writes
   `apps/site/public/reference/<provider>.json` (git-ignored, served with the site; `SKIP_REFERENCE_SNAPSHOT=1`
   skips it). The format (`reference/snapshot.ts`) is a column list plus rows with the constant fields
   stored once: the Open Filament Database shrinks from 16 MB of JSON to about 3.5 MB (850 KB
   compressed). A build never fails because a service is down: the snapshot on disk is kept, a
   response under half the old size is distrusted unless `--force`, and a site built without a
   snapshot fetches live where the provider supports it. A rebuild is skipped when both the service's
   freshness token and the build configuration match the previous snapshot. A catalog without usable
   records is treated as a failed fetch. The
   snapshot is only as new as the last deploy; deploy regularly (the Open Filament Database
   rebuilds daily) and visitors still get newer data through layer 3.
2. _In the browser._ A catalog the browser has seen is kept in IndexedDB (`apps/web/src/features/reference/catalog-db.ts`;
   the 24,000 Open Filament Database records are far past localStorage's 5 MB), with a small
   description (`ReferenceCacheMeta`: key, time, TTL, credit line, freshness token, count, and
   whether it came from the snapshot or the service) in `spoolsync:reference-cache`. The description
   is written only after the records are stored. A shared catalog identifier keeps the description
   tied to its records when multiple tabs update the cache, and records are re-validated on read. Earlier
   versions kept records in that key; they are dropped on first read. "Forget" in Settings also empties the database.
3. _Update checks._ Each provider has a `freshness` request (Open Filament Database: `api/v1/index.json`,
   token `generated_at`; FilamentColors: `?page_size=1`, token `count:firstId:firstPublishDate`, so a
   swatch edited in place is only picked up by "Fetch again"). `ReferenceController.fetchProvider`
   takes the newer of the kept copy and the snapshot by when the records were obtained. A later
   freshness check extends the TTL without changing that order. While the copy is under the current TTL
   (default 24 hours) nothing else happens. Once stale it makes the one small request: an equal token
   keeps the copy and records the check time, a changed token downloads the catalog and keeps it, and an
   unreachable service keeps the copy and says so (`CatalogInfo.note`); a failed download falls back to
   the older copy the same way. "Fetch again" downloads from the service or reloads the site snapshot
   for a snapshot-only provider. Clearing the endpoint address restores the provider's built-in
   address and paging when available. Snapshots and checks apply only
   to the provider's built-in address, paging and mapping (`buildFetchConfig(...).builtIn`); a custom
   address is fetched and cached as before.

**What a record carries beyond the spool fields.** Besides the fields a spool can be filled or
corrected with, `ReferenceFilament` carries information that is only shown, never written to a
service (SpoolSync stores no field for it): `sourceUrl` (the record's own page on the service:
`openfilamentdatabase.org/brands/<brand>/<material>/<filament>` or `filamentcolors.xyz/swatch/<id>/`,
so every proposed change can be checked at its source), `imageUrl` (FilamentColors' swatch photo,
loaded from its own host with no referrer), `dryingTemp` and `dryingHours` (Open Filament Database),
and up to five `buyLinks` per size (shop name, `https:` link and the countries the shop ships to; shops
that list the visitor's country, taken from the browser language, come first and others are marked).
All of it is re-validated on every read (`sanitizeFilament`, `sanitizeBuyLinks`), and a link that is
not `https:` is dropped. The Open Filament Database snapshot is about 6.4 MB raw (950 kB compressed)
with these.

**Tools around a catalog.** The catalog section shows when its data is from and what the
last check found (`CatalogInfo.note`), and "Check for updates" (`fetchProvider(..., { check: true })`)
asks the service whether anything changed even while the copy is fresh. "Look up a barcode"
(`ReferenceCatalog.lookupBarcode`) finds records by digits only, ignoring leading zeros, so a 12 digit
UPC finds the same product as its 13 or 14 digit EAN/GTIN form. "Export as CSV" (`referenceCsv`) writes
one line per field that would be filled or compared, plus one per spool that matched nothing, with
spreadsheet formulas defused. With focus inside a spool card, `A` accepts and `R` rejects that
card's undecided suggestions (a single listener on the panel, ignored while typing or with a
modifier). "None of these" answers are remembered across visits (`spoolsync:reference-ruled-out`,
spool keys only, its own group in Saved settings, never exported); picking a record stays per tab
like the cleanup choices.

**Files.** `--reference` (CLI) and the file loader also accept a snapshot downloaded from the site
(`/reference/<provider>.json`); `parseReferenceFile` recognises it by its shape and reads it through
the same validation, keeping its credit line.

**Duplicates.** `findDuplicateSpools(results, { isDifferent })` skips pairs a person marked "different"
in the spool drawer, so such a pair stops being reported (and cannot bridge two groups through a third
spool). `LoadInsights` reads those answers through `InsightsStorage.readDifferentPairs`.

**Guards.** `tools/icon-check.test.ts` fails when a named icon is missing from the installed icon
sets (a dependency update renaming one broke a page once); `bun run bundle:check`
(`tools/check-bundle-size.ts`, budgets in `tools/bundle-budget/check.ts`, run in CI after the build)
fails when gzipped scripts or styles outgrow their budgets; `e2e/layout.spec.ts` checks that the website's pages do not scroll sideways on a phone, large phone
and tablet.

**Fetching.** `fetch.ts` is generic and uses injected `ReferenceIO` (`fetch`, `sleep`, `now`). The
endpoint is `https:` only, with no embedded credentials and a real host; `{offset}`, `{page}` and
`{limit}` are filled in. Paging is none, a next-link path in the response (followed only within the
configured origin, with a loop guard), a record offset, or a page number, bounded by a page cap and a
record cap. Requests are paced (`minIntervalMs`), 408/425/429/5xx are retried with exponential backoff
that honors `Retry-After` (capped), a lost connection is retried once, and an `AbortSignal` stops
waits and requests. Only an `Accept` header is sent, so the request needs no CORS preflight; the
browser implementation (`apps/web/src/features/reference/reference-io.ts`) sends no cookies or referrer. A browser reports a
blocked cross-site request like a lost connection, so that error carries CORS help pointing to the file
option. `cache.ts` describes a kept catalog by its `fetchedAt`, TTL (default 24 hours, `0` always checks),
credit line and a key over the endpoint, mapping and paging, so a changed setting misses the cache;
stored records are re-validated on read. `settings.ts` sanitizes everything saved.

Cards show the
spool beside the reference record with swatches, the CIEDE2000 distance, the name/hex warnings and
each proposed field. Loading is guarded by a request revision: a newer file load, fetch or `cancel()`
makes an older response stale and it is discarded without touching state. Storage goes through
`apps/web/src/features/reference/reference-storage.ts` and is registered in `apps/web/src/features/settings/saved-data.ts`: the provider, policy and
per-provider endpoint settings in `spoolsync:reference-settings` (a portable preference), a fetched
catalog in `spoolsync:reference-cache` (its own group, device only, never exported), and accepted
changes and picked records in `spoolsync:reference-accepted` and `spoolsync:reference-choices`
(sessionStorage, like the cleanup choices). A catalog loaded from a file stays in memory; after a
reload the accepted changes are held (not discarded) until the same reference is loaded again. The Sync
page validates the accepted entries against the loaded values, merges them with the cleanup edits,
shows a notice with the count, and each change can still be left out like any other.

**CLI.** `--reference <file>` adds the safe, applicable fills from confident matches to the plan as
record edits (it needs two inventories, like `--cleanup`); `--reference-report <file>` lists every
match, proposal (including would-be overwrites), ambiguous choice and non-matching color, and alone
plans nothing and works with a single inventory. The CLI reads only the file given and never contacts a
reference service. Both are path keys in `--config` files, appear in the completion specs, `--help`,
the report schema (a `reference` object in both report kinds) and `apps/site/src/components/cli/data.ts`.

## Inventory tools, backup, and shared styles

The
"Find similar colors" section of the reference panel uses it for a chosen spool's color or a typed
hex; it is created once per catalog and spool count, so redrawing the panel keeps its open state.
`reference/correction-report.ts` turns the analysis into Markdown for a catalog's maintainers: only
matches that are certain (a clear match or a person's choice), only values that differ (a gap in the
spool is not a correction; vendor and price are skipped), color mismatches with equal color counts,
grouped by provider and record with the record's own link, and identical disagreements from several
spools counted once. The report carries values only: no spool names, ids, services, weights or
prices, and a test asserts it. "Copy catalog corrections" copies it, or downloads a `.md` file when
the clipboard is unavailable.

**Drying guide.** `core/drying.ts` holds the typical drying temperature, time and moisture rating for
common materials (matched on the material name with punctuation removed, so `PET-G`, `PETG-CF`,
`PA12-CF` and `Nylon` land on the right row) and `dryingFor`, which lets a catalog record's
`dryingTemp` and `dryingHours` take precedence, filling the other from the typical row. `spoolsToDry`
lists spools of moisture-prone materials (archived and empty ones, and materials that rarely need
drying, only on request) and `groupDrying` groups them for a dryer run. The figures are marked "typical" or "from the
catalog" and are advice, not a manufacturer's word. Workshop previews the first 30 spools in each
group and lets you expand it to reach every spool. The local drying log accepts real calendar dates.
API entries use the service, server or account identity, and native spool ID. Older unscoped records
cannot be assigned to a server or account reliably, so they retain the original service-and-ID key
used for file inventories.

**Scan lookup.** `packages/spoolsync-core/src/workflow/workshop/spool-scan.ts` (`readScan`) reads what a barcode scanner that types, or a
paste, puts in the filter box. `spoolman:12` opens that spool's drawer. The service name is
case-insensitive and a loaded spool's ID can contain spaces. A product barcode matches `upc` after
normalising UPC-A and EAN-13 to the same 13 digits, and several spools sharing one is reported
instead of guessed; anything else stays ordinary filter text. Enter in the filter box (`load.ts`)
acts on it.

The visitor types the scale reading and the empty-spool weight as decimal numbers in the display unit
(converted with `core/weight-units.ts`); the result is the remaining grams, the percentage of the
full weight, and the difference from the recorded weight, with a warning above the full weight. The
empty weight starts from the visitor's saved value for the brand, then the empty weight the
inventory records for the spool, then a typical value from a small brand table (`KNOWN_TARES`,
rounded and labelled as typical). Browser persistence remains in `packages/spoolsync-web-shared/src/features/weigh-in/saved-tares.ts`; saved values
live under `spoolsync:weigh-in` as `{ tares: { brandKey: grams } }`, validated by core's
`sanitizeTares`, which also accepts older flat maps. "Stage as edit for Sync" calls
`stageBulkEdit` (`apps/web/src/features/review/bulk-edit-storage.ts`), which merges `{ remainingWeight }` into the session-stored
bulk edit of the spool's match group (`SpoolDetail.groupId`); Sync then plans it like any bulk edit. The button is disabled when no member is in a service that stores a remaining weight
(`SpoolDetail.canStageWeight`). Staging writes nothing to a service.

**Inventory report.** `packages/spoolsync-core/src/workflow/insights/inventory-report.ts` builds the report
from `uniqueSpools` (a spool linked across services counts once, using the first finite remaining
weight when available): totals, percent left, a split by
material and by brand, spools running low under the current threshold, and spend and remaining value
from recorded prices (no currency conversion). Its adjacent modules handle report construction,
summaries, and Markdown and CSV serialization.
Weights and money are formatted through an injected `ReportFormat` built from
`units.ts`, and the CSV names its unit in the headers and defuses formula cells. `apps/web/src/features/insights/InsightsReport.svelte`
adds an "Inventory report" button beside the combined CSV button, a dialog preview, and print (a
body-level `#inventory-report-sheet` shown only under `body.printing-report`, like the label sheet),
HTML (the same DOM serialized into a standalone document), Markdown and CSV downloads.

**Since your last visit.** `LoadInsights.fileLoaded` already diffs a freshly loaded file against the
snapshot of the previous one. `packages/spoolsync-core/src/workflow/insights/since-visit.ts` turns that diff
into a compact `VisitSummary` per service (counts plus up to 40 listed spools). Browser persistence
in `apps/web/src/features/insights/since-visit.ts` keeps it under `spoolsync:since-visit` so the panel
survives a reload, and drops it as soon as the service holds a different inventory than the one it
describes (`currentVisits`). It holds ids, names and weights only, like the snapshots, and is listed with
them in the app's Settings and never exported.

**Backup and restore.** `apps/web/src/features/settings/saved-data.ts` adds `createBackup`, `inspectBackup` and `restoreBackup`
(`spoolsync-backup`, version 1; files from the older `spoolsync-settings` export also restore). The
file holds the same portable groups as the settings export, and every entry is validated by key with
`isValidEntry` both when written and when read; connections, tokens, snapshots, since-visit data,
sync history and tab-only inventories are never included or restored. The reader checks the outer
shape and size limits (`BACKUP_LIMITS`), reports what would be restored and why entries are skipped,
and only then writes, merging into or replacing the portable settings. The app's `BackupPanel.svelte` covers download, choose a file, review, confirm.

**Smaller additions.** Saved views can be shared as `?view=` (compact JSON in base64url, parsed with
`decodeViewParam` through `sanitizeSettings`, applied once when spools are first on screen, then
removed from the address) and stepped with `[` and `]` (`cycleView`). The command
palette ranks `aliases` like titles, lists recently chosen commands and spools first under "Recent"
when opened empty, and has actions for the report, weigh-in, since-last-visit, the reorder list, view
links, history export and backup or restore. Sync history can be filtered by service, method,
result and words (`filterSyncHistory`) and exported as `spoolsync-sync-history` JSON, counts and
short errors only.

**Shared styles.** `styles/modern.css` gives the modal dialogs one radius, shadow, backdrop and
scroll containment, and a shared entry and exit transition (`@starting-style` with `allow-discrete`
for `display` and `overlay`) behind `prefers-reduced-motion: no-preference`. It also sets
`color-scheme`, balanced and pretty text wrapping, tabular numbers, toast safe areas and tone edges,
and the `.skeleton` and `.empty-state` blocks. The new storage keys (`spoolsync:weigh-in`,
`spoolsync:changelog-read`, `spoolsync:since-visit`) are registered in
`SAVED_GROUPS`.

## Data health dashboard

The health dashboard turns the existing checks into one score and a
to-do list. `packages/spoolsync-core/src/workflow/health/health-score.ts` is pure:
`computeHealthScore` takes counts (the eight
`HEALTH_ISSUES`, spools without a price, spools in a possible duplicate group, spools with an
applicable cleanup suggestion) and returns a 0 to 100 score, a grade (excellent from 90, good from
75, fair from 50, poor below), and the factors that cost points. Each factor costs
`HEALTH_WEIGHTS[factor] * affected / spools`; the weights add up to 100 (impossible values 30,
missing weight 15, duplicates and cleanup 10 each, color, brand and material 8 each, price 7,
location 4), so the score means the same for 20 and 2,000 spools and a fully broken inventory scores 0. It never reads 100 while any spool needs a look. Nothing loaded gives no score.

The meter is a `role="meter"` with `aria-valuenow`,
`aria-valuetext` ("78 out of 100, Good") and a visible grade, so the color is never the only signal;
a separate `role="status"` region speaks only when the score changes (never on the first draw). The
to-do list is ranked by points. A factor button filters the inventory table through the same
`LoadInsights` filter the chips use (toggling with `aria-pressed`, scrolling the table into view
without animation under reduced motion); the cleanup factor opens the cleanup panel instead. Missing
prices are not a core health check (a price is optional in most services), so `LoadInsights` tracks
them as the extra `missing-price` filter, which saved views accept. The summary shows the tracked
filament weight through `formatWeight`, so it follows the grams or ounces setting. `wireCleanupPanel`
now returns `applicableSpools()`, which feeds the cleanup input; the dashboard draws after the panel
updates.

The trend is `apps/web/src/features/insights/health-history-storage.ts` (`spoolsync:health-history`): at most 60
points of `{ at, score, spools }`, sanitised on read, and a point equal to the last one is skipped
for six hours. One point is recorded per distinct set of loaded files and result, so redraws never
add history. The chart is a small SVG on a fixed 0 to 100 scale with an `aria-label` and a
sentence ("Up 12 points since Oct 3, 2026"). The key is in the "Stock history" saved-data group and is
portable in settings exports and backups.

## Generic import column mapper

A CSV or JSON file that smart-drop cannot assign to a service shows a "Map columns..." button next
to the "was not recognised" line (`isMappableFile`: csv, tsv, txt, json).
For wrapped JSON, the mapper skips empty and metadata arrays when looking for records. It reports
an error if a literal key and a nested field produce the same dotted column within a record.

**Decision: converter, not a source.** The mapper does not add a `SourceId`, does not touch
`core/services.ts` or `packages/spoolsync-web-shared/src/features/services/services.ts`, and never loads the mapped file as an inventory. A
read-only comparison source would need a registry entry, a capability row, a Load panel, a
planner/export behavior and CLI parity, and the registry is the single source for the supported
tools list. Loading the mapped rows as Spoolman would instead overwrite a real Spoolman inventory
in the same slot. So the mapper produces a Spoolman-format CSV to download; the person drops that
file on the page, where it goes through the normal Spoolman file importer, request revisions,
persistence and the usual import report. The output uses Spoolman's own export columns
(`filament.vendor.name`, `filament.color_hex`, ...) with generated numeric spool, filament and vendor
ids (the same filament and vendor share one id), text cells that a spreadsheet would run as a
formula carry Spoolman's leading apostrophe, and `used_weight` is folded into `remaining_weight`
because the importer rejects an empty `used_weight` cell.

The conversion rules live in `packages/spoolsync-core/src/workflow/sources/import-mapper/`: `fields.ts`
(field vocabulary, header aliases, `suggestMapping`, `headerSignature`, `validateMapping`),
`mappings.ts` (validation and size limits for portable saved mappings), `convert.ts`
(`parseSourceTable`, `parseLooseNumber`, `parseHexColor`, `convertToSpoolmanCsv`) and `report.ts`.
The package exports narrow `@spoolsync/core/import-mapper/*` entry points. `convert.ts` is imported only when conversion is needed, so
papaparse is not loaded on every page. A column layout is recognised again by `headerSignature`
(sorted, lower-cased, de-duplicated headers hashed with FNV-1a), whatever the column order. A mapping
is valid when every mapped header exists, no header feeds two fields (the UI also moves a field when
another column takes it), and brand, material or name is mapped. A bad mapping cannot produce a file:
`convertToSpoolmanCsv` throws and the download stays disabled.

**Dry run.** After every change the converted CSV is read back with the real `loadSpoolmanFile`, and
`mapperImportReport` merges the converter's skipped rows and adjusted values with the importer's
warnings into one `ImportReport`, translating the importer's `Spool N` back to the row of the original
file. The dialog shows it with `renderImportReport` (the existing report view, now split out of
`importReportView`) under "Dry run": no state, storage or service is touched. "Remember this mapping"
(default on) saves the mapping and unit for that layout; unticking forgets it. "Row N" means the Nth
data row (or JSON record), not the sheet row.

Limits: 20 MB (as smart-drop), 50,000 rows, 200 columns; JSON is flattened to dotted columns three
levels deep. A prototype-less row object keeps headers such as `__proto__` harmless. Conversion
reasons are English, like every importer warning.

## Internationalisation

`packages/spoolsync-web-shared/src/i18n/` is a small typed message catalogue with no dependency. `en.ts` is the source of truth;
`MessageKey` is its key type and every other catalogue is typed `Record<MessageKey, string>`, so a
missing or extra key fails the type check, and `i18n.test.ts` also asserts that each catalogue has
exactly English's keys, that every message parses, and that each translation uses the same
placeholders as English. At runtime lookup is per key: a key missing from a translation, or a
malformed translation, falls back to English instead of showing a blank.

Messages use ICU-lite (`format.ts`): `{name}` and `{count, plural, one {# spool} other {# spools}}`
with `=N` exact matches and a required `other`, selected with `Intl.PluralRules` for the locale.
Numbers go through a cached `Intl.NumberFormat`; `formatNumber` and `formatDate` give locale
conventions for the rest, and `packages/spoolsync-web-shared/src/features/units/units.ts` (`formatWeight`, `formatMoney`) now formats with the
page language too. Braces are reserved (no literal braces in a message). Locales are `en`, `de`,
`es`, `fr`, `nl`; `setLocale` stores the choice (`spoolsync:language`, English stores nothing), sets
`<html lang>`, and fires `spoolsync:locale-changed` so open panels redraw. The app's Settings has the language selector, with each language named in itself; the
website has none and only applies an already stored choice.

Migrated so far: the command palette (chrome and action titles), the spool drawer's section headings, the data health dashboard, the table tools, the column
mapper, the display settings, and the review part of the reference panel (filters, accept and reject,
fill and overwrite actions, match status, summary, the color finder and the corrections button). The
reference panel's provider setup (addresses, paging, field mapping), the drying guide and the
rollback tool stay English, as do core field names such as "Diameter (mm)". Everything else, including the static Astro page text, source
guides and importer warnings, stays English. `<html lang>` follows the chosen language, so on a
non-English setting the not-yet-translated static text is announced by screen readers with the wrong
language until the pages are migrated; this is the main known gap. Add strings in `en.ts` first, then
every catalogue; `t()` never needs a call-site change for a new language beyond registering it in
`LOCALES`, `LOCALE_NAMES` and `CATALOGUES`.

**The German, Spanish, French and Dutch catalogues are machine-assisted drafts and need review by
native speakers** (including terminology such as "spool", "inventory" and the gender and formality
choices) before the languages are promoted in the UI or the README.

New CSS for these features (`apps/web/src/app.css`) uses logical properties only (`inline-size`,
`margin-block`, `padding-inline`, `inset-inline-start`) so right-to-left languages can be added later.

## Inventory table tools

The loaded-spools table gained three things, all in the browser and none changing a loaded inventory.

- **Column chooser.** `apps/web/src/features/inventory/table-columns.ts` lists the nine columns; the choice is stored as
  `spoolsync:table-columns` (cleared when every column shows), sanitised on read, always includes the
  name column because it opens the spool drawer, and is portable in backups. The chooser is a
  `details` menu with real checkboxes (Escape and an outside click close it).
  A palette action runs the CSV export.
- **View exports.** The CSV and JSON contain the full filtered, sorted view regardless of how many
  rows are on screen. Both carry nozzle and bed temperature bounds in Celsius. The JSON keeps missing
  measurements as `null` and retains its version 1 format.
- **Row windowing.** Rows are built 200 at a time (`apps/web/src/features/inventory/table-window.ts`): sorting, filtering and
  grouping still use the whole list, and only the DOM is windowed, so a 5,000-spool inventory no
  longer builds thousands of rows with listeners at once. "Show 200 more" and "Show all" add rows,
  move focus to the first added row, and announce "Showing 400 of 5,000 spools" in a status region.
  The window resets when the search, filters, sort or grouping change. Label printing, saved views
  and exports use the full list. The "loaded summary" line is now `aria-live`, so filter changes
  announce the new count.
  Active filters can be cleared beside the count, even when saved views are collapsed.

## Organize (storage check)

The `shelves.ts` entry point exposes shelf views, storage actions and templates implemented in
adjacent modules. Storage actions and views share unit ordering through `shelf-order.ts`.

`packages/spoolsync-core/src/workflow/organize/organize.ts` holds the flashcard rules shared by the web
app's Organize screen and `spoolsync organize`: card order (by target location), answers
(in place or not available), search, and the progress file both read and write. A target comes from
an optional plan CSV (`ID` and `Location` columns), else the spool's saved location. Plans with
malformed quoting are rejected before replacing the current plan. A newer file choice or leaving
the screen supersedes an unfinished import. An answer is
asked again when the target changes. `OrganizeShelfMap.svelte` draws the room by reading target names
("Unit - Tier 1, Row A, Slot 3", "Unit - Box 2") and writes them back when a spool is moved on the
web app's shelf map; the progress file keeps the slot counts of the storage the user added, so its
empty slots stay along with the user's own storage types (tiered shelves, numbered boxes or open bins).
An old location outside the saved layout appears while a spool is assigned to it. It adds neither
empty cells nor capacity to the shelf map. A new session starts from
`defaultOrganizeState`, an example room; `STORAGE_TEMPLATES` offers other starting points and a blank slate.
`arrangeOrganizeSpools` plans spools into that storage, filling units in the order they were added.
`arrange-config.ts`, `arrange-card-order.ts` and `arrange-rows.ts` provide the presets, card ordering
and available destinations used by the planner.
The shelf map lists units in that same order (an explicit `unitOrder` first), with old locations
outside the layout after them by name. Renaming a storage unit keeps its placement priority.
Base-material grouping keeps numbered nylon types such as PA6 and PA12 separate. A filled grade
such as PA6-CF stays with PA6 in this mode.
Rows and slots come from the saved layout of units the user added (each has a type in `unitTypes`).
Shelf sizes treat saved unit and tier names as literal keys. An overfilled bin still shows every
assigned spool. Its occupancy counts up to its saved capacity, so free space in other units stays visible.
The back-row option prefers the deepest compatible shelf rows for regular neutral spools.
The small-spool option assigns tote space to those spools before other spools can use it.
Swiping never writes. `planOrganizeLocations` plans only the
location of in-place spools that differ: the web app writes it for server inventories through the
apply controller (rollback file always saved), and the CLI with `--write-locations --apply`.

## Share cards

`packages/spoolsync-core/src/workflow/insights/share.ts` defines everything that can be shared: a filament
card, or inventory totals with optional detail (materials, brands, colors, fill levels and the stock
trend). It lists its fields explicitly, so ids, locations, notes, lot numbers and raw records never
leave; price and total spend are opt-in and formatted in the sharer's currency. Archived spools are
left out and linked spools count once. The color wall counts each distinct color in a spool's first
available palette across its linked records. A link is the same data as base64url JSON in the URL fragment
(`#/share?c=…&s=…`), validated with a zod schema and length limit when read, so there is no server
and nothing to store. The preview and downloads use the style named in a received link.
`apps/web/src/features/share/card-svg.ts` draws each card (three filament styles,
one stats layout) as a self-contained SVG with all text escaped; the screen shows it only through
`<img>` with a text description, and `card-export.ts` turns it into a PNG to download, copy or pass
to the system share sheet.
Workshop links preselect the requested spool on the Share screen, even in inventories larger
than the picker's 200-option display limit. If the requested spool is missing, Share shows a
message and a link back to the card builder.
