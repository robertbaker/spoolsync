import { fetchWithHeaderTimeout } from "../../remote-access/fetch";

export interface TigertagSession {
  uid: string;
  email: string;
  idToken: string;
  /** Long-lived; keeps the session going without the password. */
  refreshToken: string;
  /** Epoch ms after which `idToken` must be refreshed. */
  expiresAt: number;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 30_000;

/** Google's endpoints get a deadline for the headers, so a stalled connection cannot hang a sync. */
export const defaultFetch: FetchLike = (input, init) =>
  fetchWithHeaderTimeout(fetch, input, init ?? {}, TIMEOUT_MS);
