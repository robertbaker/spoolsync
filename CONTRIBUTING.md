# Contributing to SpoolSync

Thanks for considering a contribution. For a large change, open an issue first so we can agree on the approach. For a focused fix or improvement, open a pull request with a clear summary and any relevant screenshots or examples.

## Development setup

SpoolSync uses Bun (version 1.2 or later), Astro, TypeScript, and Tailwind. The site's components come from `@r5industries/starwind-ui`, and the assistant's provider-neutral core from `@r5industries/assistant-core`. Until both are on the public npm registry, installing them needs a GitHub Packages token with `read:packages`, set up for the `@r5industries` scope in your `~/.npmrc`. After changing which library components a page renders, run `bun run --cwd apps/site sources`.

```sh
bun install
bun run dev
```

The website supports current versions of Chrome, Edge, Firefox and Safari (see `browserslist` in
`package.json`) and does not support older browsers, so modern JavaScript and CSS need no polyfills.

Run commands from the repository root so Bun resolves both workspace packages. Use Node.js 22
or later for the built CLI and its integration tests. Dependency versions are recorded in
`bun.lock`; use `bun install --frozen-lockfile` to reproduce the locked installation.

The development site runs at `http://localhost:4321`. After `bun run build`, run `bun run preview`
to serve the built site at `http://127.0.0.1:4324` (`astro preview`) and `bun run preview:app` to
serve the inventory app at `http://127.0.0.1:4325`. Set `PUBLIC_APP_URL` when
building the site to point its app links somewhere other than `https://app.spoolsync.com/`.
Deployment targets the maintainer's Cloudflare domain (`apps/site/cloudflare.config.ts` for the site,
`apps/web/cloudflare.config.ts` for the app) and needs
`CLOUDFLARE_ACCOUNT_ID` or a `cf auth login` session; contributors do not need to deploy to verify a change.
The repository is a Turborepo (`turbo.json`): `bun run build` builds the site and the app together and `bun run deploy` builds and deploys both Workers.
The `Deploy site` (`.github/workflows/deploy.yml`) and `Deploy app` (`.github/workflows/deploy-app.yml`)
workflows run `bun run deploy:site` and `bun run deploy:app` in parallel after `Release CLI` succeeds on `main`;
they need the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

## Checks

Run the checks relevant to your change before opening a pull request:

```sh
bun run check
bun run check:packages
bun run lint
bun run test
bun run test:cli
bun run docs:services:check
```

The supported-tools list lives in one registry (`packages/spoolsync-core/src/core/services.ts`, plus web
text in `packages/spoolsync-web-shared/src/features/services/services.ts`). After editing it, run `bun run docs:services` to refresh the generated
regions in the README files.

For changes to browser flows, run the end-to-end suite as well:

```sh
bunx playwright install chromium
bun run e2e
```

The end-to-end suite builds the site and the app and starts both preview servers (`astro preview` for the site, `vite preview` for the app)
automatically (`e2e/app-url.ts` names the app's address).
`bun run build` first fetches the reference-data snapshots (`bun run snapshot:reference`, about a
minute, written to the git-ignored `apps/site/public/reference/`); set `SKIP_REFERENCE_SNAPSHOT=1` to skip that
when offline.
It includes axe-core accessibility checks of the website and app in light and dark themes;
fix any reported violation rather than excluding rules.
Playwright writes its HTML report and traces to the git-ignored `.artifacts/` folder
(`.artifacts/playwright-report/`, `.artifacts/test-results/`); open the report with
`bunx playwright show-report .artifacts/playwright-report`.
In Bun, `expect(promise).rejects` waits internally and returns `void`, so omit the extra `await`
on those assertions. Keep awaiting normal async calls and Playwright assertions.
On Linux, CI installs Chromium with `bunx playwright install --with-deps chromium`.
`bun run ci` runs the services-docs check, package and app type checks, lint, unit tests, built CLI integration tests,
and end-to-end tests. It requires the browser installation above.

For documentation-only changes, verify commands against the package scripts and check relative
links. For adapter changes, include round-trip and loss-warning coverage using synthetic or
sanitized fixtures. If you have local reference exports in `ref/`, `bun tools/check-ref.ts`
performs additional read-only round-trip checks; personal exports are not required to contribute.

## Project structure

- `apps/site/` contains the Astro website with the `@astrojs/cloudflare` adapter; its redirects are on-demand routes in `src/pages/`, and `cloudflare.config.ts` configures the Worker (`bun run preview` is `astro preview`).
- `apps/web/` contains the dedicated Svelte inventory app.
- `packages/spoolsync-web-shared/` contains the browser modules (i18n, storage, units, services text) both apps import.
- `packages/spoolsync-core/` contains the shared inventory model, matching, planning, and service adapters.
- `packages/spoolsync-cli/` contains the command-line interface.
- `packages/spoolsync-cli/src/mcp/` contains the MCP server behind `spoolsync mcp` (documentation and CLI tools).
- `e2e/` contains Playwright browser flow tests.

Keep shared inventory behavior in `packages/spoolsync-core/` when it applies to both the website and CLI. Keep browser-specific behavior in `apps/site/` or `apps/web/`, and browser code both use in `packages/spoolsync-web-shared/`.

See [the architecture guide](docs/architecture.md) for the inventory lifecycle and
[the documentation index](docs/README.md) for package and converter guides.

## Releases and the changelog

`bun run release` (maintainers) bumps the version and prepends a section to
`packages/spoolsync-cli/CHANGELOG.md` listing every `feat` and `fix` commit since the last release
tag, across the whole repository, with its scope and commit link. Other commit types (`docs`,
`style`, `chore`, and so on) are left out, so write commit subjects as user-facing summaries. A `!`
after the type (`feat!:`) or a `BREAKING CHANGE:` footer marks a breaking change and makes a major
bump, so use it only when one is intended. The site footer shows this version, and its "What's
new" dialog reads that same file from GitHub.

## Formatting

`bun run format` formats `tests`, `tools`, `e2e`, `packages`, and `apps`. For individual documentation
files, use `bunx oxfmt --write README.md CONTRIBUTING.md docs` with the paths you changed.
`bun install` installs the Git hooks through `bun-git-hooks`. The pre-commit hook formats and
lint-fixes staged files, then stages those fixes. Review automatic changes before committing.

## Pull requests

- Explain the user-visible behavior or bug being addressed.
- Keep changes focused and update documentation when behavior or setup changes.
- Include steps to reproduce and verify bug fixes. Include screenshots for visible UI changes.
- Do not include credentials, personal inventory exports, or generated build output.
- Contributions are distributed under the repository's GNU AGPL version 3 license. By submitting a contribution, you agree that it may be distributed under those terms.

See [LICENSE](LICENSE) for the full license text.
