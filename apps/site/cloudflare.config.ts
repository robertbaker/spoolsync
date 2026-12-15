import { defineConfig, triggers } from "cf/config";

export default defineConfig({
  accountId: "1e577dc124a5e5df1751c0aca5a4e856",
  worker: {
    name: "spoolsync",
    compatibilityDate: "2026-11-16",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "worker/index.ts",
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: "404-page",
      runWorkerFirst: [
        "/go/*",
        "/app",
        "/app/*",
        "/load*",
        "/sync*",
        "/inventory*",
        "/connections*",
      ],
    },
    domains: ["www.spoolsync.com"],
    triggers: [
      triggers.fetch({
        pattern: "www.spoolsync.com/*",
        zone: "spoolsync.com",
      }),
    ],
  },
});
