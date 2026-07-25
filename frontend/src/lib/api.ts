/**
 * API client. Paths are identical in dev and production: Vite proxies /api to the local FastAPI
 * process, and Vercel rewrites /api to the Python function.
 */

export const API_BASE = "/api";

const TOKEN_KEY = "trustcert.session";

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface Options extends Omit<RequestInit, "body"> {
  body?: unknown;
  auth?: boolean;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { body, auth = false, headers, ...rest } = options;
  const h = new Headers(headers);

  if (body !== undefined) h.set("Content-Type", "application/json");
  if (auth) {
    const token = getToken();
    if (token) h.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the TrustCert server. Check your connection.");
  }

  if (response.status === 401 && auth) {
    setToken(null);
    throw new ApiError(401, "Your session expired. Sign in again.");
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      // FastAPI validation errors arrive as a list of objects; flatten to something readable.
      if (typeof data.detail === "string") detail = data.detail;
      else if (Array.isArray(data.detail)) {
        detail = data.detail.map((d: { msg?: string }) => d.msg ?? "Invalid value").join(". ");
      }
    } catch {
      /* response had no JSON body; the status-code message stands */
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
