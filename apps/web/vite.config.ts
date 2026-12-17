import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { cloudflare } from "@cloudflare/vite-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

import { writeAppServiceWorker } from "./src/features/offline/precache";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(appRoot, "../..");

/** Fills `dist/sw.js` from the `public/sw.js` template once the build has written every file. */
function serviceWorker(): Plugin {
  let buildDir = "";
  return {
    name: "spoolsync-app-service-worker",
    apply: "build",
    configResolved(config) {
      // The Cloudflare plugin redirects the client output, so read the directory Vite resolved.
      buildDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const template = await readFile(path.join(appRoot, "public/sw.js"), "utf8");
      await writeAppServiceWorker(buildDir, template);
    },
  };
}

export default defineConfig({
  root: appRoot,
  cacheDir: path.join(repositoryRoot, "node_modules/.vite-web"),
  base: "./",
  plugins: [tailwindcss(), svelte(), serviceWorker(), cloudflare()],
  build: {
    emptyOutDir: true,
    target: "esnext",
    assetsDir: "assets",
  },
  server: { fs: { allow: [repositoryRoot] } },
  preview: { host: "127.0.0.1", port: 4325, strictPort: true },
});
