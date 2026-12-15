import type { APIRoute } from "astro";

import { legacyPageResponse } from "../features/redirects/redirect-responses";

export const prerender = false;

export const ALL: APIRoute = ({ url }) => legacyPageResponse(url);
