import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

import { writeAppServiceWorker } from "./src/features/offline/precache";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(appRoot, "../..");
const outDir = path.join(appRoot, "dist");

/** Fills `dist/sw.js` from the `public/sw.js` template once the build has written every file. */
function serviceWorker(): Plugin {
  return {
    name: "spoolsync-app-service-worker",
    apply: "build",
    async closeBundle() {
      const template = await readFile(path.join(appRoot, "public/sw.js"), "utf8");
      await writeAppServiceWorker(outDir, template);
    },
  };
}

export default defineConfig({
  root: appRoot,
  cacheDir: path.join(repositoryRoot, "node_modules/.vite-web"),
  base: "./",
  plugins: [tailwindcss(), svelte(), serviceWorker()],
  resolve: {
    alias: {
      "~": path.join(repositoryRoot, "src"),
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    target: "esnext",
    assetsDir: "assets",
  },
  server: { fs: { allow: [repositoryRoot] } },
});
