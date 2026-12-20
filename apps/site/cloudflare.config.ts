import { defineConfig, triggers } from "cf/config";

export default defineConfig({
  accountId: "1e577dc124a5e5df1751c0aca5a4e856",
  worker: {
    name: "spoolsync",
    compatibilityDate: "2026-12-20",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: "404-page",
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
