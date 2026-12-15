import type { APIRoute } from "astro";

import { affiliateResponse } from "../../features/redirects/redirect-responses";

export const prerender = false;

export const GET: APIRoute = ({ request }) => affiliateResponse(request);
export const HEAD = GET;
