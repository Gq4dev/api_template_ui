// The one fetch wrapper every client shares: URL root, credentials, JSON and
// the error envelope. Clients only decide paths, methods and headers.
//
// Deviation from the doc's verbatim snippet: `ApiError`'s constructor cannot use
// TypeScript parameter-property shorthand because this project's tsconfig sets
// `erasableSyntaxOnly: true`. Behavior is identical.
import { API_BASE_URL } from "./config";
import type { ApiErrorBody } from "./types";
import { fromWireError } from "./wire";

export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message ?? `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    // The deployed API sits behind an edge credential. fetch defaults to
    // "same-origin", which drops credentials on exactly the cross-origin calls
    // that need them — the request then arrives anonymous and comes back 401
    // no matter how the CORS policy is written.
    //
    // Note the browser will NOT prompt for basic auth on a cross-origin fetch:
    // it only reuses credentials already cached for that origin. Until the
    // Keycloak flow lands, authenticate once by opening the API URL in a tab.
    // Against a local API with no edge auth this changes nothing.
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, fromWireError(body));
  return body as T;
}

