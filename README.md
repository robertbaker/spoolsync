<div align="center">

<img src="apps/site/public/social-card.png" alt="SpoolSync: compare every spool list" width="720">

**Compare filament spool inventories across apps, then sync the differences.**

[![npm](https://img.shields.io/npm/v/spoolsync?logo=npm&label=CLI)](https://www.npmjs.com/package/spoolsync)
[![CI](https://github.com/robertbaker/spoolsync/actions/workflows/ci.yml/badge.svg)](https://github.com/robertbaker/spoolsync/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Ko-fi](https://img.shields.io/badge/support-Ko--fi-f97316?logo=kofi&logoColor=white)](https://ko-fi.com/spool_sync)

[**Open the app**](https://app.spoolsync.com/) · [Website](https://www.spoolsync.com) · [CLI guide](packages/spoolsync-cli/README.md) · [MCP server](docs/mcp.md) · [Docs](docs/README.md)

</div>

## Contents

- [How it works](#how-it-works)
- [Supported tools](#supported-tools)
- [Get started](#get-started)
- [Connect your services](#connect-your-services)
- [Command line and MCP](#command-line-and-mcp)
- [Files, formats and limits](#files-formats-and-limits)
- [Development](#development)

## How it works

SpoolSync runs in your browser. It needs no account and never stores your inventory on its servers; when you connect to a service, your browser talks to it directly.

```mermaid
flowchart LR
    A["Your services<br/>(API or export file)"] -->|1. Load| B["Match spools"]
    B -->|2. Review| C["Pick the values to keep"]
    C -->|3. Apply| D["API write or<br/>import file"]
```

| Step          | What happens                                                                                                                                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Load**   | Fetch directly from <!-- services:api-load-inline:start -->Spoolman, TigerTag cloud, Bambuddy, or FilamentDB<!-- services:api-load-inline:end -->, or drop in export files from any supported app.                                                                           |
| **2. Review** | Spools are matched by the IDs other tools already stamp on them (such as Spoolman's `spoolstock:spool:<id>` lot number or Spoolio's `spoolmanId`). Similar spools without a shared ID are suggested for you to confirm. Where services disagree, you pick the value to keep. |
| **3. Apply**  | Write directly to <!-- services:api-write-inline:start -->Spoolman, TigerTag cloud, Bambuddy, or FilamentDB<!-- services:api-write-inline:end -->, or download updated import files for file-based services.                                                                 |

## Supported tools

SpoolSync supports <!-- services:count-inline:start -->fifteen<!-- services:count-inline:end --> tools. <!-- services:readonly-inline:start -->Spoolstock, SpoolMaster, Spool Hoarder, Spool, and SpoolKeep are read-only sources: SpoolSync reads their exports and uses their values to update other services, but they do not accept imports.<!-- services:readonly-inline:end -->

<!-- services:start -->

| Service                                                                                      | Platform                   | Read                                       | Write back                                 |
| -------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------ | ------------------------------------------ |
| [Spoolman / Spoolman-NG](https://github.com/Donkie/Spoolman)                                 | Self-hosted                | API or JSON/CSV file                       | API or JSON file                           |
| [Spoolstock](https://www.spoolstock.com)                                                     | Mobile app, Web            | CSV file                                   | Read-only                                  |
| [Spoolio](https://spoolio.net)                                                               | Web, Cloud account         | JSON file                                  | JSON file                                  |
| [TigerTag](https://tigertag.io)                                                              | Desktop app, Cloud account | Cloud or .ttag/JSON file                   | Cloud or .ttag file                        |
| [3DFilamentProfiles](https://3dfilamentprofiles.com)                                         | Web, Cloud account         | CSV/JSON file                              | CSV/JSON file                              |
| [Bambuddy](https://github.com/maziggy/bambuddy)                                              | Self-hosted                | API or CSV/JSON file                       | API or CSV file                            |
| [FilaMeter](https://filameter.com)                                                           | Web, Self-hosted           | JSON/CSV file                              | JSON/CSV file                              |
| [Filadex](https://github.com/the-luap/filadex)                                               | Self-hosted                | API or JSON/CSV file (API in the CLI only) | API or JSON/CSV file (API in the CLI only) |
| [FilamentDB](https://github.com/Pixelplanet/FilamentDB)                                      | Self-hosted                | API or ZIP/JSON file                       | API or ZIP/JSON file                       |
| [Filament DB (hyiger/filament-db)](https://github.com/hyiger/filament-db)                    | Self-hosted, Desktop app   | API or JSON/CSV file (API in the CLI only) | API or JSON/CSV file (API in the CLI only) |
| [SpoolMaster](https://apps.apple.com/us/app/spool-master/id6757678949)                       | Mobile app, Desktop app    | Excel file                                 | Read-only                                  |
| [Spool Hoarder](https://apps.apple.com/us/app/spool-hoarder/id6760682447)                    | Mobile app, Desktop app    | CSV file                                   | Read-only                                  |
| [Spool (Mac and iOS app)](https://apps.apple.com/us/app/spool-filament-tracker/id6756892049) | Mobile app, Desktop app    | JSON file                                  | Read-only                                  |
| [SpoolKeep](https://apps.apple.com/us/app/spoolkeep/id6746877203)                            | Mobile app, Desktop app    | JSON file                                  | Read-only                                  |
| PrintStudio                                                                                  | Self-hosted, Desktop app   | API or JSON file (API in the CLI only)     | API or JSON file (API in the CLI only)     |

<!-- services:end -->

<details>
<summary><b>Where to export from, and write-back notes</b></summary>

<!-- services:export-notes:start -->

| Service                          | Where the data comes from                                      | Writing back                                                                                                                                    |
| -------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Spoolman                         | Direct over your local network, or via export file             | The JSON file is for other tools; Spoolman itself cannot import it                                                                              |
| Spoolstock                       | CSV export from the app's Inventory tab                        | Does not accept imports                                                                                                                         |
| Spoolio                          | JSON export from spoolio.net settings                          | Preserves print logs and settings                                                                                                               |
| TigerTag                         | TigerTag cloud sign-in, or a .ttag / JSON backup               | Changed materials only for files                                                                                                                |
| 3DFilamentProfiles               | My Spools CSV or JSON export                                   | –                                                                                                                                               |
| Bambuddy                         | Direct via API key, or inventory CSV export                    | CSV creates new spools only; the API updates and archives with a key that has the inventory scope                                               |
| FilaMeter                        | JSON backup or filament CSV from Settings                      | –                                                                                                                                               |
| Filadex                          | JSON or CSV from the export menu; the CLI can also use its API | –                                                                                                                                               |
| FilamentDB                       | Direct via server address, or the ZIP export / spools JSON     | –                                                                                                                                               |
| Filament DB (hyiger/filament-db) | JSON snapshot or spool CSV; the CLI can also use its API       | Filament fields are shared by all of a filament's spools                                                                                        |
| SpoolMaster                      | Excel (.xlsx) export of the Stock sheet                        | Does not accept imports                                                                                                                         |
| Spool Hoarder                    | Inventory CSV or HueForge library CSV                          | Does not accept imports                                                                                                                         |
| Spool                            | JSON backup from the Mac and iOS app                           | Does not accept imports                                                                                                                         |
| SpoolKeep                        | JSON backup from the Mac and iOS app                           | Does not accept imports                                                                                                                         |
| PrintStudio                      | Material lots JSON, or the CLI over the API                    | The import file creates new lots only; the API also edits lots made in PrintStudio, never lots it synced from Spoolman, Spoolstock or InvenTree |

<!-- services:export-notes:end -->

</details>

<details>
<summary><b>Which fields are compared for each tool</b></summary>

`✓` compared, `min` only the minimum of the range is compared, `–` not compared. Brand, material, name, color and remaining weight are left out because almost every tool has them.

<!-- services:fields:start -->

| Service                          | Diameter | Density | Nozzle | Bed | Barcode | Empty spool | Location | Price | Purchased | Lot | Finish | TD  | Notes | Archived |
| -------------------------------- | -------- | ------- | ------ | --- | ------- | ----------- | -------- | ----- | --------- | --- | ------ | --- | ----- | -------- |
| Spoolman                         | ✓        | ✓       | –      | –   | ✓       | ✓           | ✓        | ✓     | ✓         | ✓   | –      | –   | ✓     | ✓        |
| Spoolstock                       | ✓        | ✓       | ✓      | ✓   | ✓       | ✓           | ✓        | ✓     | ✓         | –   | ✓      | –   | ✓     | ✓        |
| Spoolio                          | ✓        | –       | min    | min | –       | ✓           | –        | ✓     | ✓         | ✓   | ✓      | –   | ✓     | –        |
| TigerTag                         | ✓        | ✓       | min    | min | ✓       | ✓           | ✓        | –     | –         | –   | ✓      | ✓   | ✓     | –        |
| 3DFilamentProfiles               | –        | –       | –      | –   | –       | ✓           | ✓        | ✓     | ✓         | –   | ✓      | ✓   | ✓     | –        |
| Bambuddy                         | –        | –       | ✓      | –   | –       | ✓           | ✓        | ✓     | –         | ✓   | ✓      | –   | ✓     | ✓        |
| FilaMeter                        | –        | –       | –      | –   | –       | –           | ✓        | ✓     | –         | –   | –      | –   | ✓     | –        |
| Filadex                          | ✓        | –       | ✓      | –   | ✓       | –           | ✓        | ✓     | ✓         | –   | –      | –   | –     | –        |
| FilamentDB                       | ✓        | ✓       | ✓      | ✓   | ✓       | ✓           | –        | –     | –         | ✓   | ✓      | ✓   | ✓     | –        |
| Filament DB (hyiger/filament-db) | ✓        | ✓       | ✓      | min | –       | ✓           | ✓        | ✓     | ✓         | ✓   | –      | ✓   | ✓     | ✓        |
| SpoolMaster                      | ✓        | –       | ✓      | ✓   | –       | –           | ✓        | ✓     | ✓         | ✓   | –      | –   | ✓     | –        |
| Spool Hoarder                    | ✓        | –       | –      | –   | –       | ✓           | ✓        | ✓     | –         | –   | –      | ✓   | ✓     | ✓        |
| Spool                            | ✓        | –       | –      | –   | –       | ✓           | –        | ✓     | ✓         | –   | –      | –   | ✓     | ✓        |
| SpoolKeep                        | ✓        | –       | ✓      | ✓   | ✓       | –           | –        | ✓     | –         | –   | –      | –   | ✓     | –        |
| PrintStudio                      | –        | –       | –      | –   | –       | –           | –        | –     | –         | –   | –      | –   | –     | –        |

<!-- services:fields:end -->

</details>

## Get started

1. Open <https://app.spoolsync.com> and select **Take a tour**, or try the sample data.
2. Add sources from export files, or connect to a service.
3. Browse spools, follow health findings to the affected records, and review matches.
4. Stage weight and location corrections for supported sources, preview the changes, then export or confirm the write.

| Also useful        | Details                                                                                                                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rollback**       | Writes to a connected service save a rollback file first by default.                                                                                                                                                                                                        |
| **Download all**   | Load → **Download all as CSV** exports every loaded spool as one file.                                                                                                                                                                                                      |
| **Saved settings** | The browser keeps panel layout, table sort and filters, the low-stock threshold, connections you chose to keep, the last file used per service (name and date only, never contents) and your match answers. Settings shows exactly what is stored and can forget any of it. |

## Connect your services

### Spoolman

Spoolman usually runs on your local network over plain `http://`.

1. Add this to Spoolman's environment (`docker-compose.yml` `environment:` or `.env`), then restart the server:

   ```
   SPOOLMAN_CORS_ORIGIN=https://app.spoolsync.com
   ```

   On Spoolman-NG, also include the Spoolman host in `SPOOLMAN_ALLOWED_HOSTS` if configured, and enter your `SPOOLMAN_API_TOKEN` in the Spoolman form on Add Sources if you use one.

2. Use a Chromium browser (**Chrome or Edge 142+**) and choose **Allow** when asked to let the site access devices on your local network.

| Browser         | Spoolman over `http://` | Spoolman over `https://` |
| --------------- | ----------------------- | ------------------------ |
| Chromium 142+   | Works (allow access)    | Works                    |
| Firefox, Safari | Blocked                 | Works                    |

The Spoolman form on Add Sources tests your setup and shows what is missing. If it detects a CORS block, the alert expands with commands for your exact origin: Docker Compose / Portainer, `docker run`, Linux (`systemd`) and manual installs.

> [!IMPORTANT]
> Docker Compose needs `docker compose up -d` to recreate the container; a plain `restart` does not apply new environment variables. Keep any `--env-file` and `-f` options your deployment uses. On standalone Linux, update `.env` and restart the service (typically `sudo systemctl restart Spoolman`). See the [Spoolman configuration guide](https://github.com/Donkie/Spoolman/wiki/Configuration).

### TigerTag

| Method    | How                                                                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Cloud** | Sign in with your TigerTag email and password on Add Sources. SpoolSync uses TigerTag's documented REST endpoints and stores only the session token, never your password. Google sign-in accounts need a password set in the TigerTag app first. |
| **Files** | Use Export in the inventory toolbar for a `.ttag` file, or Settings → Data → Download JSON. UID-keyed JSON, JSON arrays and empty inventories work, or click **Start empty TigerTag inventory**.                                                 |

> [!WARNING]
> When opening a SpoolSync `.ttag` file in Tiger Studio Manager, choose **Restore** (even on a new account). Restore keeps IDs and remaining weights; **Import** creates duplicate copies at full weight.

## Command line and MCP

The [`spoolsync`](https://www.npmjs.com/package/spoolsync) npm package uses the same matching, planning and write adapters as the app. It requires Node.js 22 or later.

```sh
npm install --global spoolsync
spoolsync --spoolman spoolman.json --spoolstock spoolstock.csv --spoolio spoolio.json
spoolsync --spoolman spoolman.json --spoolstock spoolstock.csv --spoolio spoolio.json \
  --resolve material=spoolstock --create-in spoolio --output-dir ./updated
```

| You want to                  | Use                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Preview changes              | Run with file inputs and no `--output-dir` (dry run). Source files are never changed.           |
| Write updated files          | `--output-dir`                                                                                  |
| Read a live Spoolman         | `--spoolman-url`, optionally `--spoolman-token` or `SPOOLMAN_TOKEN`                             |
| Write to a live server       | `--apply` (never written without it)                                                            |
| Save your options            | `--save-config`                                                                                 |
| Run an MCP server over stdio | `spoolsync mcp`; writes need an explicit `allowWrites: true`. See the [MCP guide](docs/mcp.md). |

Read-only tools are inputs only: they cannot be a `--create-in` target and get no output file. See the [CLI guide](packages/spoolsync-cli/README.md) for every option, empty targets, match decisions, JSON reports and partial-write recovery.

## Files, formats and limits

<details>
<summary><b>Importing files</b></summary>

- Drop one file at a time onto its service card. An unreadable replacement keeps the previous inventory loaded.
- UTF-8 byte-order marks are accepted and empty files are reported.
- CSV accepts spreadsheet `sep=` declarations for comma, semicolon, tab and pipe.
- Header-only CSV inventories work for Bambuddy, FilaMeter and 3DFilamentProfiles. Empty CSV downloads include the columns and can be loaded again before adding spools on Sync.
- Bambuddy also accepts saved JSON inventory API responses, including arrays and empty lists.
- A spool ID appearing twice in a Spoolio, 3DFilamentProfiles or Spool file is reported on load. A Spoolstock CSV without a `short_id` column is refused.

| Number as written           | Read as                            |
| --------------------------- | ---------------------------------- |
| `12,99`, `1,5`              | Decimal comma                      |
| `1,500`, `1,234,567`        | Thousands groups                   |
| `1.234,56` or `1,234.56`    | Both styles                        |
| `0,500`, `1,5000`, `$12,99` | Unknown (ambiguous, never guessed) |

Free-text dates have no reliable zone: without one they are read as written; with one they are converted to UTC, which can move the day.

</details>

<details>
<summary><b>Exporting and writing</b></summary>

- Exports reject changes for another service, missing update targets, duplicate updates and duplicate creations. Rebuild the sync plan if an inventory changed.
- Some downloads are available without pending changes. TigerTag files and Bambuddy CSV (which creates entries rather than updating them) appear only when there is something to write.
- CSV downloads warn when backup metadata, document IDs or extension fields cannot be preserved. **Choose JSON for a complete backup.** The CLI reports the same warnings.
- If a service cannot be reloaded after a write, the writes stay in the log and you must load it again before applying more.
- Negative weights, and remaining weights above the initial weight, must be resolved before export.

</details>

<details>
<summary><b>Spoolman</b></summary>

- Stores one extruder and bed temperature, so it sits out min/max comparisons. New filaments use the midpoint of the range.
- Accepts a remaining weight only with an initial weight (the spool's or filament's); otherwise the spool is written without one and the apply log says so.
- Text over its 64-character limit (name, material, vendor, article number, location, lot number) is truncated with a warning. A stored value equal to the first 64 characters counts as the same, so a second sync plans nothing.
- Temperatures are whole degrees; values within 0.5 degrees compare as equal.
- Spoolman-NG is recognized from server info on direct writes, and from the temperature range columns in its exports, so new filaments get ranges. A file with no ranged filament looks like upstream Spoolman, so a range is written as one temperature with a warning.

</details>

<details>
<summary><b>TigerTag and Spoolio</b></summary>

- Both store one nozzle and bed temperature: only the min fields are compared, and a write sets the max to match.
- The TigerTag chip format supports only 1.75 mm and 2.85 mm. File exports warn when another diameter is converted, or names and notes are too long.
- TigerTag byte-only records cannot tell a missing secondary color from black (`#000000`); an explicit `online_color_list` keeps black.
- TigerTag cloud writes fail with a reload message if the chip changed, was removed or already exists. Only `deleted: true` marks a record deleted; `deleted_at` is ignored.
- Spoolio stores 0 for an unknown price or remaining weight.
- Spoolio turns `PLA-Glow`, `PETG+` and `PA6-CF` into base materials on import. SpoolSync keeps the exact name in the notes and restores it on load.

</details>

<details>
<summary><b>Bambuddy, FilaMeter, 3DFilamentProfiles and Filadex</b></summary>

- **Bambuddy prices** convert between cost per kilogram and price per spool using initial net weight. Without it, price is unknown and export warns.
- **Bambuddy CSV** only creates spools, includes secondary colors, and ignores `core_weight` (empty spool weight), with a warning. The API can read it.
- **Incomplete weights** on new Bambuddy or FilaMeter spools: a known remaining amount becomes the total, or a known total is treated as full. Both warn.
- **FilaMeter** has no unknown weight. A new spool without one is written as a full 1000 g (with a warning) and reads back as measured, so do not sync it elsewhere. Existing weights are left unchanged. Missing totals in CSV imports stay unknown.
- **FilaMeter** and FilamentDB require a material, and FilaMeter a filament name. Emptying one keeps the old value with a warning; a new nameless filament is "Imported Filament".
- **FilaMeter and 3DFilamentProfiles** store one primary color; exports warn about secondary colors.
- **3DFilamentProfiles** new rows follow its own export shape, and a Spoolstock link is kept as a `Lot:` line in notes.
- **Filadex** keeps weights in kg plus a remaining percentage, and one color per spool.

</details>

<details>
<summary><b>FilamentDB and Filament DB (hyiger)</b></summary>

- **FilamentDB** keeps one color per spool.
- **FilamentDB sign-in** is checked with a sync request, the only route that rejects a bad token across origins before touching the disk. A valid token makes the server scan every spool, which can be slow; a passed check is reused for a minute. Any other answer stops the load with "Could not verify the FilamentDB sign-in".
- **Filament DB** rejects cross-origin browser requests, so its API is CLI only. In the browser, load a JSON snapshot or spool CSV.
- **Filament DB** limits a spool label or lot number to 200 characters: longer ones are left unchanged on update and omitted from new spools, with a warning. Spools sharing a filament must agree on filament-level fields in one run, or the change fails.

</details>

<details>
<summary><b>Read-only sources</b></summary>

<!-- services:readonly-names-inline:start -->Spoolstock, SpoolMaster, Spool Hoarder, Spool, and SpoolKeep<!-- services:readonly-names-inline:end --> do not accept imports.

| Source        | Notes                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SpoolMaster   | No record IDs, so spools are identified by worksheet row; the Shopping List sheet is ignored. A remaining percentage above 1 is percentage points; 0 to 1 is an Excel fraction (0.5 is 50%) and is reported, since it could mean 0.5%. A sheet with duplicate numeric columns it reads (weights, remaining, price, price per kg, diameter, temperatures) is refused; other duplicates keep the first. |
| Spool Hoarder | Reads inventory and HueForge library CSVs. HueForge rows have no weights and `Owned` false loads as archived. Deleted rows are skipped. A gross `weightBasis` is converted to net when empty spool weight is known.                                                                                                                                                                                   |
| Spool         | One nozzle and bed temperature. Locations are only slot numbers, so they are not read. Finished or archived spools load as archived.                                                                                                                                                                                                                                                                  |
| SpoolKeep     | Counts spools, so each unit (new and used) loads as its own spool with unknown weights; an entry with none left loads as one archived spool. Backups that expand to too many spools are refused.                                                                                                                                                                                                      |

A byte-order mark at the start of a Spoolio, Spool or SpoolKeep JSON file is ignored.

</details>

<details>
<summary><b>How materials and finishes are compared</b></summary>

| Values                                     | Result                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| "Silk, Matt" and "Matte, Silk"             | Equal (finish words compare as a set)                                                |
| PLA and PLA-Glow, HSPLA or PLA-Ultra-Matte | Not a conflict: the specific one fills in the base type, and is never replaced by it |
| PETG and PLA, PA6 and PA12, PLA and PLA-CF | Conflict                                                                             |

</details>

## Development

Requires Bun 1.2 or later. The stack is Astro 7 (website), Svelte (app), Tailwind 4 and Starwind UI, in a Turborepo. Starwind components are vendored, so installing needs no GitHub token.

```sh
bun install
bun run dev        # website at http://localhost:4321
bun run dev:web    # app at http://localhost:5173
bun run ci         # all checks
```

| Command                            | Does                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `bun run check`                    | Astro, Svelte and root type checks                                     |
| `bun run check:packages`           | Library and CLI type checks                                            |
| `bun run lint`                     | Lint                                                                   |
| `bun run test`                     | Unit tests                                                             |
| `bun run test:cli`                 | Build the CLI and test it under Node                                   |
| `bun run e2e`                      | Playwright end-to-end tests                                            |
| `bun run build`                    | Build the website and app                                              |
| `bun run preview` / `preview:app`  | Serve builds on ports 4324 / 4325                                      |
| `bun run deploy`                   | Build and deploy both to Cloudflare Workers                            |
| `bun run spoolsync:sync -- --help` | Run the CLI from source                                                |
| `bun run spoolsync:release`        | Release the CLI to GitHub and npm (needs credentials and a clean tree) |
| `bun tools/check-ref.ts`           | Read-only round-trip checks on local exports in `ref/`                 |

```mermaid
flowchart TD
    core["packages/spoolsync-core<br/>model, matching, planning, adapters"]
    shared["packages/spoolsync-web-shared<br/>i18n, storage, units, service text"]
    cli["packages/spoolsync-cli<br/>npm CLI and MCP server"]
    web["apps/web<br/>app.spoolsync.com"]
    site["apps/site<br/>www.spoolsync.com"]
    core --> cli
    core --> shared
    core --> web
    core --> site
    shared --> web
    shared --> site
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and pull requests, and [docs/architecture.md](docs/architecture.md) for the code layout. The website redirects its old `/app/` address to the app.

## Support the project

SpoolSync is free and maintained in spare time. If it saves you effort, you can
[donate on Ko-fi](https://ko-fi.com/spool_sync). Found a problem?
[Report an issue](https://github.com/robertbaker/spoolsync/issues/new).

## License

SpoolSync is open source under the GNU AGPL version 3; see [LICENSE](LICENSE) for the full terms. The web
app's Starwind primitives include MIT-licensed code; see
[apps/web/src/components/starwind-primitives/UPSTREAM.md](apps/web/src/components/starwind-primitives/UPSTREAM.md).
Third-party asset credits and icon attributions are listed in [CREDITS](CREDITS.md).

## Trademarks

SpoolSync is an independent project and is not affiliated with, endorsed by, or sponsored by any of
the services it works with. The names of those services, and Bambu Lab, are trademarks or property
of their respective owners.
Their names and logos appear only to identify compatibility.
