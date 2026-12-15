import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({
  dev: {
    inspectorPort: 9235,
    port: 4325,
  },
  assetsDirectory: "dist",
});
