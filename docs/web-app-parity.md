# Web app parity audit

The Svelte app (`apps/web`) replaced the website's Astro inventory workflow (`/load`, `/sync`,
`/inventory`), which has been removed. This is the record of that audit; the "Astro source" columns
name files that are now only in git history.

Status: **Done** (in the app), **Partial** (some of it), **Missing** (not in the app).

## Loading inventories

| Feature                                                          | Astro source                                        | Status |
| ---------------------------------------------------------------- | --------------------------------------------------- | ------ |
| Multi-file drop with service detection and ambiguous-file choice | `load/smart-drop.ts`                                | Done   |
| Per-service file picker (`accept` from read formats)             | `load/file-source.ts`, `SourcePanel.astro`          | Done   |
| Spoolman connection, fetch, CORS help                            | `connections/spoolman.ts`, `SpoolmanSetupHelp`      | Done   |
| Bambuddy direct fetch (address, API key, forget)                 | `load/api-sources.ts`                               | Done   |
| FilamentDB direct fetch (address, session token, forget)         | `load/api-sources.ts`                               | Done   |
| TigerTag cloud fetch and connection form                         | `connections/tigertag.ts`, `TigertagConnectionForm` | Done   |
| Unload one service                                               | `load/state.ts` (`unload`)                          | Done   |
| Unload all                                                       | `load.astro#unload-all`                             | Done   |
| Start an empty inventory for a writable service                  | `load.astro` (`-empty` buttons)                     | Done   |
| Sample inventories and `?sample=1` demo link                     | `apps/web/src/features/sources/sample-data.ts`      | Done   |
| Opt-in auto-fetch of connected services                          | `load.astro#auto-fetch`                             | Done   |
| File history reminder (name, size, count, date)                  | `load/file-history-view.ts`                         | Done   |
| First-five-spools preview of each dropped file                   | `load/import-report-view.ts`                        | Done   |
| Import mapper for unknown CSV/JSON                               | `load/import-mapper.ts`, `lib/import-mapper/`       | Done   |

## Inventory view

| Feature                                               | Astro source                                                                                   | Status |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ |
| Searchable, filterable spool table                    | `load/inventory-table.ts`                                                                      | Done   |
| Column choice, sort, windowed rendering               | `load/table-tools.ts`, `apps/web/src/features/inventory/table-columns.ts`                      | Done   |
| Table export (CSV)                                    | core `workflow/export/view-export.ts`                                                          | Done   |
| Combined CSV of every loaded spool                    | core `workflow/export/combined.ts`                                                             | Done   |
| Saved views                                           | `load/views-panel.ts`, `apps/web/src/features/inventory/saved-views.ts`                        | Done   |
| Spool detail drawer                                   | `load/spool-drawer*.ts`                                                                        | Done   |
| Per-service stat cards                                | `load/loaded-stats.ts`                                                                         | Done   |
| Remaining-filament chart (service, material, brand)   | `load/loaded-chart.ts`                                                                         | Done   |
| Stock trend and cost charts                           | `load/trend-chart.ts`, `load/cost-chart.ts`                                                    | Done   |
| Insights (duplicates, changes since visit, watchlist) | `load/insights*.ts`, `load/since-visit-panel.ts`                                               | Done   |
| Low-stock threshold and per-material rules            | `load/low-stock-rules.ts`                                                                      | Done   |
| Grams/ounces toggle                                   | `packages/spoolsync-web-shared/src/features/units/units.ts`, header                            | Done   |
| Camera QR scan to find a spool                        | `load/camera-scanner.ts`, core `workflow/workshop/spool-scan.ts`                               | Done   |
| Printable labels with QR codes                        | `load/label-sheet.ts`, `apps/web/src/features/workshop/`                                       | Done   |
| Drying guide panel                                    | `load/drying-panel.ts`                                                                         | Done   |
| Weigh-in                                              | `load/weigh-in-panel.ts`, `packages/spoolsync-web-shared/src/features/weigh-in/saved-tares.ts` | Done   |
| Inventory report (view, download, print)              | `load/report-panel.ts`, `packages/spoolsync-core/src/workflow/insights/inventory-report.ts`    | Done   |

## Health and cleanup

| Feature                                                    | Astro source               | Status |
| ---------------------------------------------------------- | -------------------------- | ------ |
| Health findings linked to spools                           | `load/health-dashboard.ts` | Done   |
| Bulk remaining-weight and location fixes                   | Svelte only                | Done   |
| Reorder list (copy, download)                              | `load/reorder-panel.ts`    | Done   |
| Reorder list by brand: shop links, CSV, print              | `load/reorder-panel.ts`    | Done   |
| Cleanup rules (normalize brands, materials, notes, values) | `load/cleanup-*.ts`        | Done   |
| Reference data lookup (colors, temps, densities)           | `load/reference-*.ts`      | Done   |

## Sync and apply

| Feature                                                   | Astro source                                               | Status |
| --------------------------------------------------------- | ---------------------------------------------------------- | ------ |
| Possible matches with confirm and reject                  | `sync/suggestions-view.ts`                                 | Done   |
| Bulk answer for pending matches; reset match answers      | `SyncSession.decideAll`, `resetDecisions`                  | Done   |
| Differences with per-field resolution, undo and redo      | `sync/groups-view.ts`                                      | Done   |
| Bulk edit form                                            | `sync/bulk-edit-*.ts`                                      | Done   |
| Review queue, jump bar, swipe review mode                 | core `workflow/sync/review-queue.ts`, `review/jump-bar.ts` | Done   |
| Plan preview, per-field inclusion                         | `sync/plan-preview.ts`                                     | Done   |
| File export per service and "download every changed file" | `sync/download-controller.ts`                              | Done   |
| Spoolman write with rollback file                         | `sync/apply-controller.ts`                                 | Done   |
| Writes to Bambuddy, FilamentDB, TigerTag                  | `sync/apply-services.ts`                                   | Done   |
| Rollback from a downloaded rollback file                  | `sync/rollback-view.ts` (`/sync#rollback`)                 | Done   |
| Copy plan summary; copy equivalent CLI command            | `clipboard.ts`, core `workflow/sync/cli-command.ts`        | Done   |
| Print-friendly Sync page                                  | `styles/print.css`                                         | Done   |

## Settings and app shell

| Feature                                                | Astro source                                                                   | Status |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ------ |
| Sync history with saved rollbacks                      | Svelte only                                                                    | Done   |
| Sync history filter, copy, JSON export, clear          | `sync/history-view.ts`                                                         | Done   |
| Saved settings: list, forget per group                 | `saved-data-dialog.ts`, `apps/web/src/features/settings/saved-data.ts`         | Done   |
| Settings export and import (`spoolsync-settings` JSON) | `apps/web/src/features/settings/settings-transfer.ts`                          | Done   |
| Backups                                                | `backup-section.ts`, `apps/web/src/features/settings/backup.ts`                | Done   |
| Theme and palette picker                               | `display-settings.ts`, `palette-picker.ts`                                     | Done   |
| Price currency symbol                                  | `display-settings.ts`                                                          | Done   |
| Language picker (en, de, es, fr, nl)                   | `display-settings.ts`, `packages/spoolsync-web-shared/src/i18n/`               | Done   |
| Command palette and keyboard shortcuts help            | `packages/spoolsync-web-shared/src/features/command-palette/`, `shortcuts*.ts` | Done   |
| "Updated to vX" notice; palette section commands       | `changelog-announce.ts`, `palette/`                                            | Done   |
| Guided tour and setup wizard                           | `scripts/tour/`, `scripts/setup/`                                              | Done   |
| Installable PWA and offline page                       | `packages/spoolsync-web-shared/src/features/offline/`, `pages/offline.astro`   | Done   |

## Where the app differs from the Astro pages

- Screens: Inventory, Insights (charts, health, report), Sync, Health (cleanup, reference), Workshop
  (labels, camera scan, weigh-in, drying) and Settings. Stock history is recorded when an inventory
  loads.
- Share (filament cards and inventory stats as images or links) exists only in the app.
- The detail drawer opens from a "Details" button or by clicking a spool row. It supports inline
  Watch/Watching, Print labels, Weigh-in, Duplicate resolution ("Different spools"), weight-change
  history, and staging eligible weight or location fixes for the selected record. The spool name
  links to Sync for cross-source review, and the Workshop button pre-selects the spool in Workshop.
- The import mapper converts to a Spoolman file (the core converter's only target). Other targets are
  reached by starting an empty inventory in Sync.
- Saved-view filters that need Insights data (duplicates, watched, missing price) apply without that
  part in Inventory; Insights lists those spools.
- Drying dates are remembered per spool in the app (the Astro panel did not store them).
- Language: the picker is in Settings → Preferences, and every screen, dialog and tour step follows
  it. Text that comes from core, adapters or the CLI stays English: service names, service and
  Spoolman messages, cleanup rule names and match, skip and conflict reasons, catalog notes, report
  and export files, printed labels and shared card images. App text lives under `app.*` keys in
  `packages/spoolsync-web-shared/src/i18n/`; components read it through `tr()` in `apps/web/src/i18n.ts`, which redraws
  them when the language changes. The German, Spanish, French and Dutch text is machine-assisted and
  needs a native speaker's review.
- Reference catalogs are read from the website (`/reference/*`, CORS enabled) because the app's own
  origin serves its HTML for unknown paths. If that is blocked, providers fetch live.
- The service worker registers only on production HTTPS hosts, never on loopback, where the CLI serves
  the app.

## Cutover notes

- The app is served from its own Worker at `https://app.spoolsync.com` (see `apps/web/cloudflare.config.ts`).
  Browser storage is per origin, so connections, preferences, and saved history from
  `www.spoolsync.com` do not carry over. Settings → Move to another browser exports and imports
  preferences and match answers; connections are entered again.
- Spoolman must allow `https://app.spoolsync.com` through CORS.
- The website's `/load`, `/sync`, `/inventory` and `/connections` addresses redirect to the app. What the removed pages stored on `www.spoolsync.com` is not migrated: the
  website's Saved settings dialog was removed too, as the pages had hardly been used.
- Camera scanning needs `camera=(self)`, which `apps/web/public/_headers` sets.
- The site's `/reference/*` rule sends `Access-Control-Allow-Origin: *` so the app can read the
  catalog snapshots; deploy the site to enable it.
