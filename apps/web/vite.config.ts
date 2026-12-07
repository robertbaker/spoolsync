import path from "node:path";
import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(appRoot, "../..");

export default defineConfig({
  root: appRoot,
  base: "./",
  plugins: [tailwindcss(), svelte()],
  resolve: {
    alias: {
      "~": path.join(repositoryRoot, "src"),
    },
  },
  build: {
    outDir: path.join(repositoryRoot, "dist/app"),
    emptyOutDir: true,
    target: "esnext",
    assetsDir: "assets",
  },
  server: { fs: { allow: [repositoryRoot] } },
});
