# Web app notes

The Svelte app (`apps/web`) replaced the website's former Astro inventory pages (`/load`, `/sync`,
`/inventory`, `/connections`), which have been removed. The feature-by-feature audit that confirmed
parity is in git history; this page keeps what still matters about how the app behaves.

## App behavior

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
- Drying dates are remembered per spool in the app.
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
