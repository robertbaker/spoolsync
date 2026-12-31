import path from "node:path";
import { fileURLToPath } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import mdx from "@astrojs/mdx";
import {
  astroViteDefaults,
  excludeTestsFromOptimizeDeps,
  NATIVE_EXTERNALS,
  skipWindowsAstroClientEntryCheck,
  stripHtmlInputForSsr,
  WATCH_IGNORED,
} from "@r5industries/astro-kit/vite";
import { SITE_URL } from "@spoolsync/web-shared/config/site";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import { defineConfig, svgoOptimizer } from "astro/config";
import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_DEV = process.env["NODE_ENV"] === "development";
const DISABLE_TOOLBAR = process.env["DISABLE_ASTRO_TOOLBAR"] === "true";
const targets = browserslistToTargets(browserslist());

const viteDefaults = astroViteDefaults({ isDev: IS_DEV, targets });

export default defineConfig({
  site: SITE_URL,
  output: "static",
  adapter: cloudflare({ imageService: "compile" }),
  // Nothing here uses sessions; without this the adapter adds a KV namespace to the Worker.
  session: false,
  // Pages build to `connections.html` etc., which Workers assets serve at `/connections`; `ignore`
  // lets `/app/` reach its redirect route instead of being rewritten to `/app` first.
  trailingSlash: "ignore",
  build: {
    format: "file",
    inlineStylesheets: "auto",
  },
  devToolbar: { enabled: !DISABLE_TOOLBAR },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "hover",
  },
  experimental: {
    svgOptimizer: svgoOptimizer(),
  },
  markdown: {
    syntaxHighlight: "shiki",
    // Emit both themes as CSS variables; global.css picks one by `.dark`.
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
    },
  },
  security: {
    checkOrigin: true,
    csp: {
      scriptDirective: {
        resources: [
          { resource: "'self'", kind: "element" },
          { resource: "'unsafe-inline'", kind: "element" },
          { resource: "'none'", kind: "attribute" },
        ],
      },
      styleDirective: {
        resources: [
          { resource: "'self'", kind: "element" },
          { resource: "'unsafe-inline'", kind: "element" },
          { resource: "'unsafe-inline'", kind: "attribute" },
        ],
      },
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https:",
        "font-src 'self'",
        // The changelog dialog reads the CLI changelog from GitHub; the app has its own policy.
        "connect-src 'self' https://raw.githubusercontent.com",
        "frame-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ],
    },
  },
  integrations: [
    mdx(),
    icon({
      iconDir: "src/assets/logos",
    }),
  ],
  vite: {
    plugins: [
      tailwindcss({ optimize: false }),
      stripHtmlInputForSsr(),
      skipWindowsAstroClientEntryCheck(),
      excludeTestsFromOptimizeDeps(),
    ],
    server: {
      fs: {
        strict: true,
        allow: [__dirname],
      },
      watch: { ignored: [...WATCH_IGNORED, "**/.artifacts/**"] },
    },
    optimizeDeps: {
      include: ["astro-icon"],
      exclude: [],
      force: false,
      holdUntilCrawlEnd: true,
    },
    build: {
      ...viteDefaults.build,
      rollupOptions: { external: [...NATIVE_EXTERNALS, "@bruits/satteri-wasm32-wasi"] },
    },
    esbuild: viteDefaults.esbuild,
    cacheDir: "node_modules/.vite",
    css: { devSourcemap: IS_DEV, ...viteDefaults.css },
  },
});
