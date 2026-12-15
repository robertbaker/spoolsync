import type { APIRoute } from "astro";

import { legacyAppResponse } from "../../features/redirects/redirect-responses";

export const prerender = false;

export const ALL: APIRoute = () => legacyAppResponse();
