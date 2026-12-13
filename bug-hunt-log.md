# Bug hunt log — 2026-12-12

Branch `codex/dedicated-svelte-app` at `c584247`. Focus: the last three commits (storage arrange, share card fix, organize/share).

## Where I checked

| Area                                                     | File(s)                                                                         | Result                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Auto-arrange planner                                     | `packages/spoolsync-core/src/workflow/organize-arrange.ts`                      | **Bug 1** (confirmed with a probe test)                                             |
| Shelf parse/format, sizes, templates, add/remove storage | `packages/spoolsync-core/src/workflow/organize-shelves.ts`                      | Root cause of Bug 1 is `shelfSizes` growing from card targets; the rest looks right |
| Organize cards, decisions, plan CSV, location writes     | `packages/spoolsync-core/src/workflow/organize.ts`                              | No bugs found                                                                       |
| CLI `organize` flags and run order                       | `packages/spoolsync-cli/src/organize.ts`                                        | **Bug 2**, **Bug 3** (minor)                                                        |
| Web Organize screen: arrange/undo/move/tryChange         | `apps/web/src/components/OrganizeScreen.svelte`                                 | No bugs found; arrange can be undone                                                |
| Shelf map: bin capacity label, drag/drop, remove         | `apps/web/src/components/OrganizeShelfMap.svelte`                               | **Nit 4**                                                                           |
| Share encode/decode and inventory totals                 | `packages/spoolsync-core/src/workflow/share.ts`, `breakdown.ts` (`remainingBy`) | **Nit 5**                                                                           |
| Share trend source                                       | `apps/web/src/components/ShareScreen.svelte:70`                                 | No bugs found                                                                       |
| Checks                                                   | `check:packages`, `check` (astro + svelte-check), `lint`, `test`                | All pass: 1923 tests, 0 type errors, 0 lint errors                                  |

Not checked: `e2e`, `test:cli`, the rest of the web app (the `be8ca3a` parity commit), adapters, and the worker.

## Findings

### Bug 1 — Arrange puts spools on shelves and slots that don't exist

`organize-arrange.ts:58-61`. The comment says the sizes come from the storage itself, but only _units_ are limited to `state.layout`. `shelfSizes(cards, layout)` still grows tiers and slot counts from every card's target, including pending spools whose inventory location is old or wrong.

Repro: storage `S` has 1 tier with 2 slots. Four PLA spools, one with the old location `S - Tier 9, Slot 40`. Result:

```
spoolman:1 → S - Tier 1, Slot 1
spoolman:2 → S - Tier 1, Slot 2
spoolman:3 → S - Tier 9, Slot 1   ← tier does not exist
spoolman:4 → S - Tier 9, Slot 2   ← tier does not exist
unplaced: 0                        ← should be 2
```

The phantom tier also counts as a front row (depth 0), and the "did not fit" count goes too low. The same happens when an old location's slot number is higher than the saved slot count, as in `Slot 15` on a 10-slot tier.
Fix: build the rows from `state.layout` only. Look up confirmed spools there, and skip the ones whose slot is outside it.

### Bug 2 — `--arrange` is silently ignored with `--write-locations`

`organize.ts` (CLI): `writeLocations` runs and returns before the `--arrange` block. So `organize --arrange --write-locations` writes the old plan and never arranges or says so. Either reject the combination or arrange first.

### Bug 3 — `--template blank` drops the `--plan` that was just loaded

The CLI applies `--plan` first and `--template` after it. `applyStorageTemplate(…, "blank")` resets `plan` to `{}`, so `--plan x.csv --template blank` throws the imported plan away. Apply the template before the plan, or keep a plan that was passed in.

### Nit 4 — No space in the bin tier label

`OrganizeShelfMap.svelte:133`: `{tier.tier}{#if tier.capacity}…` For a bin, `tier.tier` is `""`, so the label is fine ("3 of 12"). But the label has no separator if a named tier ever has a capacity. Cosmetic only.

### Nit 5 — Negative remaining weights lower inventory totals

`share.ts:155-157`: `remaining += spool.remainingWeight` adds negative weights (Spoolman allows over-use), which lowers the shared total. `remainingBy` does the same per row and clamps only the row at the end. Consider `Math.max(0, …)` for each spool.

## Fixes (same day, uncommitted)

| #   | Fix                                                                                     | Test                                                                             |
| --- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | `organize-arrange.ts`: rows come from `state.layout` only (`shelfSizes` no longer used) | `organize.test.ts` "never arranges into tiers or slots…" (fails on the old code) |
| 2   | CLI `parseOrganizeArgs` rejects `--arrange` with `--write-locations`                    | `cli/organize.test.ts` "refuses to arrange and write locations…"                 |
| 3   | CLI applies `--template` before `--plan`                                                | `cli/organize.test.ts` "keeps a plan given with the blank template"              |
| 4   | Shelf map label puts " · " between a tier name and the bin count                        | e2e (label not asserted)                                                         |
| 5   | `share.ts` and `breakdown.ts` count negative remaining weight as 0                      | `share.test.ts` "an over-used spool counts as empty…"                            |

Docs: `packages/spoolsync-cli/README.md` and `docs/architecture.md`.
Checks: check:packages, check, lint, test (1927 pass), test:cli (49 pass), e2e (247 pass).

## Second pass

| Area                                                | File(s)                                                               | Result                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Share card SVG (escaping, layout, sparkline, donut) | `apps/web/src/lib/share/card-svg.ts`                                  | No bugs found                                                                             |
| Share PNG/copy/share sheet                          | `apps/web/src/lib/share/card-export.ts`                               | No bugs found                                                                             |
| Share screen (link decode, spool picker, trend)     | `apps/web/src/components/ShareScreen.svelte`                          | No bugs found                                                                             |
| Stock trend and history storage                     | `stock-trend.ts`, `src/lib/browser/storage/stock-history.ts`          | No bugs found; the history keeps only non-negative totals, so shared trends always decode |
| Service worker and headers                          | `apps/web/public/sw.js`, `_headers`                                   | No bugs found                                                                             |
| Web apply wrapper, saved-data groups                | `apps/web/src/lib/workspace-apply.ts`, `src/lib/saved-data/groups.ts` | No bugs found                                                                             |
| Organize screen: swipe, import, download            | `OrganizeScreen.svelte`                                               | **Bug 6** (fixed)                                                                         |
| Storage setup form                                  | `OrganizeStorageSetup.svelte`                                         | No bugs found                                                                             |
| Move on the shelf map vs. arrange                   | `organize-shelves.ts` `moveOrganizeSpool`                             | **Bug 7** (fixed)                                                                         |

### Bug 6 — The progress download could be cut off (fixed, uncommitted)

`OrganizeScreen.svelte` revoked the blob URL right after `click()` on a link that wasn't in the page, which Firefox can cancel. It now uses the shared `download` helper (attaches the link, revokes after 1 s). An e2e test checks the download finishes.

### Bug 7 — One move saves every old location as storage, and arrange then fills it

`moveOrganizeSpool` saves `shelfSizes(cards, layout)`, which grows from _every_ card's target. After moving one spool, old inventory locations become saved storage: `Garage` becomes an unlimited bin, and `S - Tier 7, Slot 30` adds a 30-slot tier. Arrange then puts spools there (confirmed by a probe test: moisture-sensitive spools went to "Garage", PLA to the phantom Tier 7). This was already there in `c584247`; the first fix doesn't cover it.

**Fix (uncommitted):** `moveOrganizeSpool(state, key, location)` no longer takes the cards and never changes `layout`. Arrange also skips units with no entry in `unitTypes`, which repairs progress saved by older versions. Phantom tiers or slots that an older move saved _inside_ a real unit are still kept, because they look the same as storage the user resized. Tests: the updated "draws shelves, and a move leaves the saved storage alone" and the new "does not arrange into units that were never added as storage".

Checks after the second pass: check:packages, check, lint, test (1928 pass), test:cli (49 pass), e2e (248 pass).

## Third pass

| Area                                                                   | File(s)                                                                             | Result                                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Language choice (`2b377a8`): catalogue loading, cross-tab sync, picker | `apps/web/src/lib/i18n.ts`, `src/lib/i18n/index.ts`, `SettingsPreferences.svelte`   | No bugs found; top-level await loads the stored language before first render             |
| Settings export/import, portable keys                                  | `src/lib/saved-data/portable.ts`, `settings-transfer.ts`, `SettingsTransfer.svelte` | No bugs found (Organize progress is left out of exports on purpose; it has its own file) |
| Backup panel                                                           | `BackupPanel.svelte`                                                                | No bugs found                                                                            |
| PWA registration and update prompt                                     | `apps/web/src/lib/pwa-register.ts`, `PwaStatus.svelte`                              | No bugs found                                                                            |
| Inventory table: sort, filters, "Linked to"                            | `apps/web/src/lib/inventory-table.ts`, `src/scripts/load/inventory-row.ts`          | **Bug 8** (fixed)                                                                        |

Not checked yet: the rest of `apps/web/src/lib` (insights charts, workshop scan/drying, review extras, rollback report storage), adapters, worker.

### Bug 8 — The "Linked to" column never showed PrintStudio (fixed, uncommitted)

Both inventory tables (web app and Astro Load page) had their own hard-coded list of 14 services and left out `printstudio`, so a spool linked to PrintStudio showed nothing for it. AGENTS.md also forbids hard-coded tool lists. Fix: `linkedSummary` in `packages/spoolsync-core/src/workflow/spool-detail.ts` builds the text from the registry-derived `CROSS_ID_LABELS`, the same source as the spool drawer's `linkedIds`. Both tables use it. Output is unchanged for the existing services. Tests: `linked-summary.test.ts` (including "every other service in the registry"). Also removed a duplicate doc comment left in `inventory-table.ts`.

Checks: check:packages, check, lint, test (1930 pass).
