import { defineConfig } from "cf/config";

export default defineConfig({
  accountId: "1e577dc124a5e5df1751c0aca5a4e856",
  worker: {
    name: "spoolsync-app",
    compatibilityDate: "2026-12-20",
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: "single-page-application",
    },
    domains: ["app.spoolsync.com"],
  },
});
