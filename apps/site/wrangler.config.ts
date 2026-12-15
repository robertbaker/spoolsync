import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({
  minify: true,
  dev: {
    inspectorPort: 9234,
    port: 4324,
  },
  assetsDirectory: "dist",
});
