# @spoolsync/web-shared

Private workspace package with the browser modules that both the website (`apps/site`) and the
inventory app (`apps/web`) import: message catalogues (`i18n/`), DOM and storage helpers
(`browser/`), site and app addresses (`config/`), and the parts of a few features they share
(`features/<name>/`: services text, units, affiliates, weigh-in tares, keyboard shortcuts, offline
install, changelog, command-palette ranking, accent palettes).

Import modules by path, without the extension: `@spoolsync/web-shared/features/units/units`.
`i18n` and `features/affiliates` resolve to their `index.ts`. The package ships TypeScript source and
has no build step; each app's bundler compiles it.

Keep inventory rules in `packages/spoolsync-core`. Put code here only when both apps use it; a
feature used by one app stays in that app's `features/<name>/` folder.
