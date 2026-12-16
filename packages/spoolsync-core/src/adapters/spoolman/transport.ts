import { withoutCrossOriginRedirects } from "../../remote-access/fetch";
import { z } from "../../zod";
import {
  normalizeBaseUrl,
  needsLocalNetworkFlag,
  SpoolmanError,
  type SpoolmanConnection,
} from "./connection";

const DEFAULT_TIMEOUT_MS = 15_000;

/** The server's own explanation from an error body (`message` or `detail`), else its plain text. */
function errorDetail(body: string): string {
  const text = body.trim();
  if (!text) return "";
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      const { message, detail } = parsed as { message?: unknown; detail?: unknown };
      const found = [message, detail].find((value) => typeof value === "string" && value.trim());
      if (typeof found === "string") return found.trim().slice(0, 300);
    }
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return text.slice(0, 300);
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RequestOptions<T> {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  schema: z.ZodType<T>;
  /** Cancels the request when aborted (in addition to the transport's own timeout). */
  signal?: AbortSignal;
  cache?: RequestCache;
}

/** HTTP operations used by the endpoint client; implementations can replace the transport. */
export interface SpoolmanTransport {
  readonly baseUrl: URL;
  apiUrl(path: string, query?: RequestOptions<unknown>["query"]): string;
  requestInit(init?: RequestInit): RequestInit;
  request<T>(method: string, path: string, options: RequestOptions<T>): Promise<T>;
  /**
   * Like `request`, plus the server's `X-Total-Count` when it sent a readable one. Optional: a
   * transport without it is paged one request at a time, as before.
   */
  requestPage?<T>(
    method: string,
    path: string,
    options: RequestOptions<T>,
  ): Promise<{ data: T; totalCount?: number }>;
  send(
    method: string,
    path: string,
    options: Omit<RequestOptions<unknown>, "schema">,
  ): Promise<{ body: string; totalCount?: number }>;
}

export class HttpSpoolmanTransport implements SpoolmanTransport {
  readonly baseUrl: URL;
  private readonly token: string | undefined;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly pageProtocol: string | undefined;

  constructor(
    connection: SpoolmanConnection,
    // A redirect to another origin would carry the request body (and token headers) there.
    fetchImpl: FetchLike = withoutCrossOriginRedirects((input, init) => fetch(input, init)),
    pageProtocol: string | undefined = globalThis.location?.protocol,
  ) {
    this.baseUrl = normalizeBaseUrl(connection.baseUrl);
    this.token = connection.token?.trim() || undefined;
    this.timeoutMs = connection.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = fetchImpl;
    this.pageProtocol = pageProtocol;
  }

  /** Builds an `/api/v1` URL under the base, keeping any path prefix (e.g. a reverse proxy). */
  apiUrl(path: string, query?: RequestOptions<unknown>["query"]): string {
    const url = new URL(this.baseUrl);
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/api/v1${path}`;
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  /** Fetch options every request shares, including the Local Network Access flag when needed. */
  requestInit(init: RequestInit = {}): RequestInit {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (this.token) headers.set("authorization", `Bearer ${this.token}`);
    const out: RequestInit & { targetAddressSpace?: string } = {
      ...init,
      headers,
      redirect: "follow",
      credentials: "omit",
    };
    if (needsLocalNetworkFlag(this.baseUrl, this.pageProtocol)) out.targetAddressSpace = "local";
    return out;
  }

  async request<T>(method: string, path: string, options: RequestOptions<T>): Promise<T> {
    const { body } = await this.send(method, path, options);
    return this.parse(body, options.schema, path);
  }

  async requestPage<T>(
    method: string,
    path: string,
    options: RequestOptions<T>,
  ): Promise<{ data: T; totalCount?: number }> {
    const { body, totalCount } = await this.send(method, path, options);
    const data = this.parse(body, options.schema, path);
    return totalCount === undefined ? { data } : { data, totalCount };
  }

  async send(
    method: string,
    path: string,
    options: Omit<RequestOptions<unknown>, "schema">,
  ): Promise<{ body: string; totalCount?: number }> {
    // One deadline for the request and for reading the body, plus the caller's own cancellation.
    const deadline = AbortSignal.timeout(this.timeoutMs);
    const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;
    const init: RequestInit = { method, signal };
    if (options.cache) init.cache = options.cache;
    if (options.body !== undefined) {
      init.body = JSON.stringify(options.body);
      init.headers = { "content-type": "application/json" };
    }
    let response: Response;
    let body: string;
    try {
      response = await this.fetchImpl(this.apiUrl(path, options.query), this.requestInit(init));
      if (response.status === 403) {
        // 403 is not always the token (Spoolman-NG also uses it for a CORS origin), so say what it said.
        const detail = errorDetail(await response.text());
        throw new SpoolmanError(
          "auth",
          detail ? `Spoolman refused the request: ${detail}` : "Spoolman refused the request (403)",
          403,
        );
      }
      if (response.status === 401) {
        void response.body?.cancel().catch(() => {});
        throw new SpoolmanError(
          "auth",
          this.token
            ? "Spoolman rejected the token"
            : "Spoolman requires a token (SPOOLMAN_API_TOKEN on Spoolman-NG)",
          response.status,
        );
      }
      // The deadline covers reading the body as well as receiving headers.
      body = await response.text();
    } catch (error) {
      if (error instanceof SpoolmanError) throw error;
      if (options.signal?.aborted) throw new SpoolmanError("network", "Request cancelled");
      if (deadline.aborted) {
        throw new SpoolmanError(
          "timeout",
          `Spoolman did not answer within ${this.timeoutMs / 1000}s`,
        );
      }
      // Browsers report CORS, mixed-content, permission and DNS failures identically.
      throw new SpoolmanError(
        "network",
        `Could not reach Spoolman at ${this.baseUrl.origin}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!response.ok) {
      const detail = body;
      throw new SpoolmanError(
        "http",
        `Spoolman returned HTTP ${response.status} for ${method} ${path}${detail ? `: ${detail.slice(0, 300)}` : ""}`,
        response.status,
      );
    }
    // Only readable cross-origin when the server lists it in Access-Control-Expose-Headers.
    const rawTotal = response.headers.get("x-total-count");
    const total = rawTotal?.trim() ? Number(rawTotal) : Number.NaN;
    return Number.isInteger(total) && total >= 0 ? { body, totalCount: total } : { body };
  }

  private parse<T>(text: string, schema: z.ZodType<T>, path: string): T {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new SpoolmanError("parse", `Spoolman sent something other than JSON for ${path}`);
    }
    const result = schema.safeParse(body);
    if (!result.success) {
      throw new SpoolmanError(
        "parse",
        `Unexpected response for ${path}: ${z.prettifyError(result.error).slice(0, 300)}`,
      );
    }
    return result.data;
  }
}
