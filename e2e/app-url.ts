/** Where the built app preview runs during the end-to-end tests (`apps/web/cloudflare.config.ts`). */
export const APP_URL = process.env.PLAYWRIGHT_APP_URL ?? "http://127.0.0.1:4325/";
