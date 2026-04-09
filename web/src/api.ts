const raw = import.meta.env.VITE_API_URL;

/** API origin, or `/api` in dev when VITE_API_URL is unset (Vite proxy). */
export const API_BASE =
  typeof raw === "string" && raw.trim().length > 0
    ? raw.trim().replace(/\/$/, "")
    : import.meta.env.DEV
      ? "/api"
      : "";

const TOKEN_KEY = "trustcert_token";
const INST_KEY = "trustcert_institution_id";

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

/** Portal JWT is scoped to one institution; we store its id for UI state. */
export function setLoggedInInstitutionId(id: string | null) {
  if (id) sessionStorage.setItem(INST_KEY, id);
  else sessionStorage.removeItem(INST_KEY);
}

export function getLoggedInInstitutionId(): string | null {
  return sessionStorage.getItem(INST_KEY);
}

/** If only a session token exists, recover `sub` for portal UI. */
export function syncInstitutionIdFromToken() {
  const t = getStoredToken();
  if (!t || getLoggedInInstitutionId()) return;
  try {
    const part = t.split(".")[1];
    if (!part) return;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64 + "===".slice((b64.length + 3) % 4);
    const json = JSON.parse(atob(pad)) as { sub?: string };
    if (json.sub) setLoggedInInstitutionId(json.sub);
  } catch {
    /* ignore */
  }
}

export async function apiFetch(
  path: string,
  opts: RequestInit & { auth?: boolean } = {},
): Promise<Response> {
  const { auth = false, headers: hdrs, ...rest } = opts;
  const headers = new Headers(hdrs);
  if (rest.body && typeof rest.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (auth) {
    const t = getStoredToken();
    if (t) headers.set("Authorization", `Bearer ${t}`);
  }
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  return fetch(url, { ...rest, headers });
}
